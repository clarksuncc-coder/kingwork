import { isErpLoggedIn, loadErpSession } from './erpConnection'
import { loadMcpConnectors, type McpConnector } from './mcpConnection'

export type UserBindStatus = {
  bound: boolean
  expired: boolean
  bindUrl?: string
  expiresAt?: string | null
  scopes?: string[]
  userId?: string
  error?: string
}

/** Strip trailing /mcp → mid-tier origin (scheme+host+port[+path prefix]) */
export function getMidtierBase(connectorOrUrl: McpConnector | string): string {
  const url = typeof connectorOrUrl === 'string' ? connectorOrUrl : connectorOrUrl.url
  const trimmed = url.trim().replace(/\/$/, '')
  if (trimmed.endsWith('/mcp')) {
    return trimmed.slice(0, -4).replace(/\/$/, '') || trimmed
  }
  try {
    const u = new URL(trimmed)
    return `${u.protocol}//${u.host}`
  } catch {
    return trimmed
  }
}

export function connectorAuthToken(connector: McpConnector): string {
  if (connector.authToken.trim()) return connector.authToken.trim()
  const header = connector.headers.find((h) => h.key.toLowerCase() === 'authorization')
  if (!header) return ''
  const value = header.value.trim()
  return value.toLowerCase().startsWith('bearer ') ? value.slice(7).trim() : value
}

export function connectorLabel(connector: Pick<McpConnector, 'name' | 'code'>): string {
  return connector.name.trim() || connector.code || '连接器'
}

export function listUserBindingConnectors(): McpConnector[] {
  return loadMcpConnectors().filter((c) => c.userBinding && c.url.trim())
}

export function findUserBindingConnector(hint?: {
  connectorId?: string
  connectorCode?: string
}): McpConnector | null {
  const list = listUserBindingConnectors()
  if (hint?.connectorId) {
    const byId = list.find((c) => c.id === hint.connectorId)
    if (byId) return byId
  }
  if (hint?.connectorCode) {
    const byCode = list.find((c) => c.code === hint.connectorCode)
    if (byCode) return byCode
  }
  return list.length === 1 ? list[0] : null
}

export function requireErpUserId(): string {
  const session = loadErpSession()
  if (!isErpLoggedIn(session) || !session) {
    throw new Error('请先登录 ERP（左下角），再绑定或调用按用户隔离的连接器')
  }
  return String(session.identity.id)
}

type ProxyOauthResponse = {
  ok?: boolean
  status?: number
  body?: unknown
  location?: string
  error?: string
}

async function oauthProxy(payload: {
  base: string
  authToken: string
  action: 'status' | 'start' | 'unbind'
  userId: string
}): Promise<ProxyOauthResponse> {
  const res = await fetch('/kingwork-oauth-proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = (await res.json().catch(() => ({}))) as ProxyOauthResponse
  if (!res.ok && data.error) {
    throw new Error(data.error)
  }
  return data
}

export async function fetchUserBindStatus(
  base: string,
  mcpToken: string,
  userId: string,
): Promise<UserBindStatus> {
  const data = await oauthProxy({
    base,
    authToken: mcpToken,
    action: 'status',
    userId,
  })
  if (data.status && data.status >= 400) {
    const body = data.body as { error?: string; detail?: string } | null
    throw new Error(body?.detail || body?.error || `HTTP ${data.status}`)
  }
  const body = (data.body || {}) as UserBindStatus
  return {
    bound: Boolean(body.bound),
    expired: Boolean(body.expired),
    bindUrl: body.bindUrl,
    expiresAt: body.expiresAt ?? null,
    scopes: body.scopes,
    userId: body.userId || userId,
  }
}

/**
 * Open the mid-tier OAuth page in a popup.
 * The Vite proxy attaches Bearer and returns the 302 Location (or JSON bindUrl)
 * so the browser never follows the redirect as a JSON API.
 */
export async function openUserBindPopup(
  base: string,
  mcpToken: string,
  userId: string,
  windowName = 'kingwork-oauth',
): Promise<Window | null> {
  const data = await oauthProxy({
    base,
    authToken: mcpToken,
    action: 'start',
    userId,
  })
  const location =
    data.location ||
    (typeof data.body === 'object' &&
    data.body &&
    'bindUrl' in (data.body as object)
      ? String((data.body as { bindUrl?: string }).bindUrl || '')
      : '')
  if (!location) {
    throw new Error(data.error || '无法获取授权地址（oauth/start）')
  }
  const safeName = windowName.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 48) || 'kingwork-oauth'
  const popup = window.open(location, safeName, 'width=720,height=720')
  return popup
}

export async function unbindUser(
  base: string,
  mcpToken: string,
  userId: string,
): Promise<void> {
  const data = await oauthProxy({
    base,
    authToken: mcpToken,
    action: 'unbind',
    userId,
  })
  if (data.status && data.status >= 400) {
    const body = data.body as { error?: string; detail?: string } | null
    throw new Error(body?.detail || body?.error || `解绑失败 HTTP ${data.status}`)
  }
}

/** Poll status until bound, popup closed, or timeout */
export async function waitForUserBind(
  base: string,
  mcpToken: string,
  userId: string,
  opts?: { popup?: Window | null; timeoutMs?: number; intervalMs?: number },
): Promise<UserBindStatus> {
  const timeoutMs = opts?.timeoutMs ?? 180_000
  const intervalMs = opts?.intervalMs ?? 2000
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (opts?.popup && opts.popup.closed) {
      return fetchUserBindStatus(base, mcpToken, userId)
    }
    const status = await fetchUserBindStatus(base, mcpToken, userId)
    if (status.bound && !status.expired) return status
    await new Promise((r) => setTimeout(r, intervalMs))
  }
  return fetchUserBindStatus(base, mcpToken, userId)
}

export function describeUserBindStatus(s: UserBindStatus | null): string {
  if (!s) return '未知'
  if (s.bound && !s.expired) return '已绑定'
  if (s.bound && s.expired) return '已过期'
  return '未绑定'
}
