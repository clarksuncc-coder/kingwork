import {
  connectorToEndpoint,
  type McpConnector,
  type McpEndpoint,
} from './mcpConnection'

export type McpToolInfo = {
  name: string
  description?: string
  inputSchema?: Record<string, unknown>
}

type ProxyEnvelope = {
  ok?: boolean
  status?: number
  sessionId?: string
  body?: unknown
  error?: string
}

type JsonRpcSuccess = {
  jsonrpc?: string
  id?: number | string
  result?: unknown
  error?: { code?: number; message?: string; data?: unknown }
}

const PROTOCOL_VERSION = '2025-06-18'

/** Structured MCP HTTP / mid-tier errors */
export class McpClientError extends Error {
  status?: number
  code?: string
  bindUrl?: string
  userId?: string
  body?: unknown

  constructor(
    message: string,
    opts?: {
      status?: number
      code?: string
      bindUrl?: string
      userId?: string
      body?: unknown
    },
  ) {
    super(message)
    this.name = 'McpClientError'
    this.status = opts?.status
    this.code = opts?.code
    this.bindUrl = opts?.bindUrl
    this.userId = opts?.userId
    this.body = opts?.body
  }
}

/** Per-endpoint session cache */
const sessionByEndpoint = new Map<string, string>()

function endpointKey(ep: McpEndpoint): string {
  return `${ep.url}|${ep.authToken}|${JSON.stringify(ep.headers)}`
}

export function clearMcpClientCache(): void {
  sessionByEndpoint.clear()
}

function parseMidtierErrorBody(body: unknown): {
  error?: string
  detail?: string
  bindUrl?: string
  userId?: string
} {
  if (!body || typeof body !== 'object') return {}
  const o = body as Record<string, unknown>
  return {
    error: typeof o.error === 'string' ? o.error : undefined,
    detail: typeof o.detail === 'string' ? o.detail : undefined,
    bindUrl: typeof o.bindUrl === 'string' ? o.bindUrl : undefined,
    userId:
      typeof o.userId === 'string'
        ? o.userId
        : typeof o.user_id === 'string'
          ? o.user_id
          : undefined,
  }
}

/** Mid-tier unbound: user_not_bound, or a vendor alias such as lark_not_bound. */
export function isUserNotBoundError(code: string | undefined): boolean {
  if (!code) return false
  return code === 'user_not_bound' || /^[a-z0-9]+(?:_[a-z0-9]+)*_not_bound$/.test(code)
}

function throwFromHttpEnvelope(envelope: ProxyEnvelope): never {
  const status = envelope.status || 0
  const parsed = parseMidtierErrorBody(envelope.body)

  if (status === 403 && isUserNotBoundError(parsed.error)) {
    throw new McpClientError('请先绑定当前用户后再使用此连接器', {
      status,
      code: 'user_not_bound',
      bindUrl: parsed.bindUrl,
      userId: parsed.userId,
      body: envelope.body,
    })
  }

  if (
    status === 400 &&
    (parsed.error === 'kingwork_user_required' ||
      /kingwork.?user|X-Kingwork-User-Id/i.test(parsed.detail || parsed.error || ''))
  ) {
    throw new McpClientError(
      '缺少当前用户身份：请先登录 ERP，或会话不受支持（需 X-Kingwork-User-Id）',
      {
        status,
        code: 'kingwork_user_required',
        body: envelope.body,
      },
    )
  }

  const detail =
    parsed.detail ||
    parsed.error ||
    (typeof envelope.body === 'object' && envelope.body
      ? JSON.stringify(envelope.body)
      : `HTTP ${status}`)
  throw new McpClientError(`MCP 请求失败：${detail}`, {
    status,
    code: parsed.error,
    body: envelope.body,
  })
}

async function proxyRpc(
  ep: McpEndpoint,
  rpc: Record<string, unknown>,
): Promise<{ sessionId?: string; result: unknown }> {
  const key = endpointKey(ep)
  const res = await fetch('/kingwork-mcp-proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: ep.url,
      authToken: ep.authToken,
      headers: ep.headers,
      timeoutSec: ep.timeoutSec,
      sessionId: sessionByEndpoint.get(key),
      rpc,
    }),
  })

  const envelope = (await res.json().catch(() => ({}))) as ProxyEnvelope
  if (!res.ok && envelope.error && !envelope.status) {
    throw new McpClientError(envelope.error)
  }
  if (envelope.sessionId) {
    sessionByEndpoint.set(key, envelope.sessionId)
  }
  if (!envelope.ok && envelope.status && envelope.status >= 400) {
    throwFromHttpEnvelope(envelope)
  }

  const rpcBody = envelope.body as JsonRpcSuccess | null
  if (rpcBody?.error) {
    throw new McpClientError(
      rpcBody.error.message || `JSON-RPC error ${rpcBody.error.code}`,
      { body: rpcBody.error },
    )
  }
  return { sessionId: envelope.sessionId, result: rpcBody?.result }
}

async function ensureInitialized(ep: McpEndpoint): Promise<void> {
  await proxyRpc(ep, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'kingwork', version: '0.1.0' },
    },
  })
  try {
    await proxyRpc(ep, {
      jsonrpc: '2.0',
      method: 'notifications/initialized',
      params: {},
    })
  } catch {
    /* ignore */
  }
}

export async function mcpHealth(url: string): Promise<boolean> {
  try {
    const q = new URLSearchParams({ base: url })
    const res = await fetch(`/kingwork-mcp-proxy/health?${q.toString()}`)
    if (!res.ok) return false
    const data = (await res.json().catch(() => ({}))) as { status?: string; mode?: string }
    return data.status === 'ok' || res.ok
  } catch {
    return false
  }
}

function requireEndpoint(ep: McpEndpoint): void {
  if (!ep.url.trim()) throw new Error('请先填写服务器地址')
  const hasAuth =
    Boolean(ep.authToken.trim()) ||
    ep.headers.some(
      (h) => h.key.toLowerCase() === 'authorization' && h.value.trim().length > 0,
    )
  if (!hasAuth) throw new Error('请填写 Bearer Token 或 Authorization Header')
}

export async function mcpListTools(ep: McpEndpoint): Promise<McpToolInfo[]> {
  requireEndpoint(ep)
  sessionByEndpoint.delete(endpointKey(ep))
  await ensureInitialized(ep)
  const { result } = await proxyRpc(ep, {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {},
  })

  const toolsRaw =
    result && typeof result === 'object' && 'tools' in (result as object)
      ? ((result as { tools?: unknown[] }).tools ?? [])
      : []

  return toolsRaw.map((t) => {
    const item = t as {
      name?: string
      description?: string
      inputSchema?: Record<string, unknown>
    }
    return {
      name: item.name || 'unknown',
      description: item.description,
      inputSchema: item.inputSchema,
    }
  })
}

export async function mcpCallTool(
  name: string,
  args: Record<string, unknown>,
  ep: McpEndpoint,
): Promise<unknown> {
  requireEndpoint(ep)
  await ensureInitialized(ep)
  const { result } = await proxyRpc(ep, {
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name, arguments: args },
  })
  return result
}

export function endpointFromConnector(c: McpConnector): McpEndpoint {
  return connectorToEndpoint(c)
}

export function formatMcpCallResult(result: unknown): string {
  if (result == null) return JSON.stringify({ ok: true })
  if (typeof result === 'string') return result
  if (typeof result === 'object' && result && 'content' in (result as object)) {
    const content = (result as { content?: Array<{ type?: string; text?: string }> }).content
    if (Array.isArray(content)) {
      const texts = content
        .filter((c) => c?.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text as string)
      if (texts.length) return texts.join('\n')
    }
  }
  return JSON.stringify(result)
}
