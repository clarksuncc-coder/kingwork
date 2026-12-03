import { isErpLoggedIn, loadErpSession } from './erpConnection'

export type McpHeader = { key: string; value: string }

export type McpCachedTool = {
  name: string
  description?: string
  inputSchema?: Record<string, unknown>
  /** When false, tool is excluded from chat (whitelist). Default true after test. */
  enabled: boolean
  /** Heuristic: mutating tools default off unless user enables */
  likelyWrite?: boolean
}

export type McpConnector = {
  id: string
  /** Display name, e.g. Lark */
  name: string
  /** Immutable after create; used in tool prefix mcp_<code>_ */
  code: string
  description: string
  category: string
  docsUrl: string
  serverType: 'streamable-http'
  url: string
  authType: 'bearer'
  authToken: string
  headers: McpHeader[]
  timeoutSec: number
  /** Master switch: only enabled+tested connectors join chat */
  enabled: boolean
  /** Allow likely-write tools that user also toggled on */
  allowWrites: boolean
  /**
   * Per-user OAuth on a shared mid-tier.
   * Kingwork injects X-Kingwork-User-Id and shows bind / unbind.
   * Mid-tier contract (any vendor): Bearer plus
   * GET /oauth/status, GET /oauth/start, POST /oauth/unbind;
   * unbound calls return HTTP 403 { error: "user_not_bound", bindUrl, userId }.
   * Existing Lark gateways that return lark_not_bound are accepted too.
   */
  userBinding: boolean
  testedAt: string | null
  tools: McpCachedTool[]
}

const LEGACY_KEY = 'kingwork.mcpConnection'
const STORAGE_KEY = 'kingwork.mcpConnectors'

export const DEFAULT_KINGWORK_MCP_URL = 'http://124.221.158.110:3100/mcp'
/** Shared multi-user Lark mid-tier MCP endpoint (Bearer = MCP_AUTH_TOKEN) */
export const DEFAULT_LARK_MCP_URL = 'http://124.221.158.110:3200/mcp'
export const KINGWORK_USER_HEADER = 'X-Kingwork-User-Id'

export function newConnectorId(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function createEmptyConnector(partial?: Partial<McpConnector>): McpConnector {
  return {
    id: newConnectorId(),
    name: '',
    code: '',
    description: '',
    category: '消息通信',
    docsUrl: '',
    serverType: 'streamable-http',
    url: '',
    authType: 'bearer',
    authToken: '',
    headers: [{ key: 'Authorization', value: '' }],
    timeoutSec: 60,
    enabled: false,
    allowWrites: false,
    userBinding: false,
    testedAt: null,
    tools: [],
    ...partial,
  }
}

export function createKingworkMcpTemplate(authToken = ''): McpConnector {
  const token = authToken.trim()
  return createEmptyConnector({
    name: 'kingwork-mcp',
    code: 'kingwork',
    description: 'Kingwork 远程 MCP 样板（ping / echo）',
    category: '样板',
    docsUrl: '',
    url: DEFAULT_KINGWORK_MCP_URL,
    authToken: token,
    headers: token
      ? [{ key: 'Authorization', value: `Bearer ${token}` }]
      : [{ key: 'Authorization', value: '' }],
  })
}

export function createLarkConnectorTemplate(): McpConnector {
  return createEmptyConnector({
    name: 'Lark',
    code: 'lark',
    description:
      '企业共享 Lark 中台（kingwork-lark-mcp multi_user）。全员共用 URL + MCP Bearer；视野由当前登录用户 X-Kingwork-User-Id 决定，勿存 UAT。',
    category: '消息通信',
    docsUrl: 'https://open.larksuite.com',
    url: DEFAULT_LARK_MCP_URL,
    authToken: '',
    headers: [{ key: 'Authorization', value: '' }],
    userBinding: true,
  })
}

/** Legacy saved connectors had no userBinding flag. Do not branch new UI on this. */
export function isLarkConnector(c: Pick<McpConnector, 'code' | 'name'>): boolean {
  return c.code === 'lark' || /lark|feishu|飞书/i.test(c.name)
}

/** Heuristic write detection for P2 defaults */
export function isLikelyWriteTool(name: string): boolean {
  const n = name.toLowerCase()
  return (
    n.includes('_create') ||
    n.includes('_update') ||
    n.includes('_delete') ||
    n.includes('_send') ||
    n.includes('message_create') ||
    n.includes('permissionmember') ||
    n.includes('_import')
  )
}

function normalizeCode(code: string): string {
  return code
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function normalizeConnector(raw: Partial<McpConnector> & { id?: string }): McpConnector {
  const code = normalizeCode(raw.code || raw.name || 'mcp')
  const authToken = typeof raw.authToken === 'string' ? raw.authToken.trim() : ''
  let headers = Array.isArray(raw.headers)
    ? raw.headers
        .map((h) => ({
          key: String(h?.key || '').trim(),
          value: String(h?.value || ''),
        }))
        .filter((h) => h.key)
    : []

  if (authToken && !headers.some((h) => h.key.toLowerCase() === 'authorization')) {
    headers = [{ key: 'Authorization', value: `Bearer ${authToken}` }, ...headers]
  }

  const tools = Array.isArray(raw.tools)
    ? raw.tools.map((t) => ({
        name: String(t.name || ''),
        description: t.description,
        inputSchema: t.inputSchema,
        enabled: t.enabled !== false,
        likelyWrite: Boolean(t.likelyWrite ?? isLikelyWriteTool(String(t.name || ''))),
      }))
    : []

  return {
    id: raw.id || newConnectorId(),
    name: (raw.name || code).trim(),
    code,
    description: (raw.description || '').trim(),
    category: (raw.category || '消息通信').trim(),
    docsUrl: (raw.docsUrl || '').trim(),
    serverType: 'streamable-http',
    url: (raw.url || '').trim().replace(/\/$/, ''),
    authType: 'bearer',
    authToken,
    headers,
    timeoutSec:
      typeof raw.timeoutSec === 'number' && raw.timeoutSec >= 1 && raw.timeoutSec <= 600
        ? Math.floor(raw.timeoutSec)
        : 60,
    enabled: Boolean(raw.enabled),
    allowWrites: Boolean(raw.allowWrites),
    userBinding:
      typeof raw.userBinding === 'boolean'
        ? raw.userBinding
        : isLarkConnector({ code, name: (raw.name || code).trim() }),
    testedAt: typeof raw.testedAt === 'string' ? raw.testedAt : null,
    tools,
  }
}

function migrateLegacy(): McpConnector[] {
  try {
    const raw = localStorage.getItem(LEGACY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as {
      url?: string
      authToken?: string
      enabled?: boolean
    }
    if (!parsed.url && !parsed.authToken) return []
    const c = createKingworkMcpTemplate(parsed.authToken || '')
    c.url = (parsed.url || DEFAULT_KINGWORK_MCP_URL).replace(/\/$/, '')
    c.enabled = Boolean(parsed.enabled)
    localStorage.removeItem(LEGACY_KEY)
    return [c]
  } catch {
    return []
  }
}

export function loadMcpConnectors(): McpConnector[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      const migrated = migrateLegacy()
      if (migrated.length) {
        saveMcpConnectors(migrated)
        return migrated
      }
      return []
    }
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.map((item) => normalizeConnector(item as Partial<McpConnector>))
  } catch {
    return []
  }
}

export function saveMcpConnectors(connectors: McpConnector[]): void {
  const normalized = connectors.map((c) => normalizeConnector(c))
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
}

export function upsertMcpConnector(connector: McpConnector): McpConnector[] {
  const list = loadMcpConnectors()
  const next = normalizeConnector(connector)
  const idx = list.findIndex((c) => c.id === next.id)
  if (idx >= 0) {
    // code immutable once created with tools/tested or existing
    const prev = list[idx]
    next.code = prev.code
    list[idx] = next
  } else {
    if (list.some((c) => c.code === next.code)) {
      throw new Error(`编码已存在：${next.code}`)
    }
    list.push(next)
  }
  saveMcpConnectors(list)
  return list
}

export function deleteMcpConnector(id: string): McpConnector[] {
  const list = loadMcpConnectors().filter((c) => c.id !== id)
  saveMcpConnectors(list)
  return list
}

/** Ready for chat: enabled, has url, tested, has at least one enabled tool */
export function isConnectorChatReady(c: McpConnector): boolean {
  if (!c.enabled || !c.url.trim() || !c.testedAt) return false
  const hasAuth =
    Boolean(c.authToken.trim()) ||
    c.headers.some(
      (h) => h.key.toLowerCase() === 'authorization' && h.value.trim().length > 0,
    )
  if (!hasAuth) return false
  if (c.userBinding && !isErpLoggedIn(loadErpSession())) return false
  return c.tools.some((t) => t.enabled && (!t.likelyWrite || c.allowWrites))
}

export function listChatReadyConnectors(): McpConnector[] {
  return loadMcpConnectors().filter(isConnectorChatReady)
}

export function isMcpReady(): boolean {
  return listChatReadyConnectors().length > 0
}

/** @deprecated use connector fields; kept for health URL helper */
export function mcpHealthUrl(mcpUrl: string): string {
  const trimmed = mcpUrl.trim().replace(/\/$/, '')
  if (trimmed.endsWith('/mcp')) {
    return `${trimmed.slice(0, -4)}/health`
  }
  try {
    const u = new URL(trimmed)
    u.pathname = '/health'
    u.search = ''
    u.hash = ''
    return u.toString()
  } catch {
    return trimmed
  }
}

/** Endpoint payload for MCP client/proxy */
export type McpEndpoint = {
  url: string
  authToken: string
  headers: McpHeader[]
  timeoutSec: number
}

export function connectorToEndpoint(c: McpConnector): McpEndpoint {
  // Drop any stale per-user header from stored connector config — always inject fresh
  const headers = c.headers.filter(
    (h) => h.key.trim().toLowerCase() !== KINGWORK_USER_HEADER.toLowerCase(),
  )
  if (
    c.authToken.trim() &&
    !headers.some((h) => h.key.toLowerCase() === 'authorization' && h.value.trim())
  ) {
    headers.unshift({ key: 'Authorization', value: `Bearer ${c.authToken.trim()}` })
  }

  const session = loadErpSession()
  if (c.userBinding) {
    if (!isErpLoggedIn(session) || !session) {
      const label = c.name.trim() || c.code || '该连接器'
      throw new Error(`${label}按登录用户隔离，请先登录 ERP（左下角）。`)
    }
    headers.push({
      key: KINGWORK_USER_HEADER,
      value: String(session.identity.id),
    })
  } else if (isErpLoggedIn(session) && session) {
    headers.push({
      key: KINGWORK_USER_HEADER,
      value: String(session.identity.id),
    })
  }

  return {
    url: c.url.trim().replace(/\/$/, ''),
    authToken: c.authToken.trim(),
    headers: headers.filter((h) => h.key.trim()),
    timeoutSec: c.timeoutSec || 60,
  }
}
