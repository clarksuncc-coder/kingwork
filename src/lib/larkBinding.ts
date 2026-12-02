import { isErpLoggedIn, loadErpSession } from './erpConnection'
import {
  isLarkConnector,
  loadMcpConnectors,
  type McpConnector,
} from './mcpConnection'

export type LarkBindStatus = {
  bound: boolean
  expired: boolean
  bindUrl?: string
  expiresAt?: string | null
  scopes?: string[]
  userId?: string
  error?: string
}

/** Strip trailing /mcp → mid-tier origin (scheme+host+port[+path prefix]) */
export function getLarkMidtierBase(connectorOrUrl: McpConnector | string): string {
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

export function findLarkConnector(): McpConnector | null {
  return loadMcpConnectors().find((c) => isLarkConnector(c) && c.url.trim()) || null
}

export function requireErpUserId(): string {
  const session = loadErpSession()
  if (!isErpLoggedIn(session) || !session) {
    throw new Error('请先登录 ERP（左下角），再绑定或调用 Lark')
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
  const res = await fetch('/kingwork-lark-oauth-proxy', {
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

export async function fetchLarkBindStatus(
  base: string,
  mcpToken: string,
  userId: string,
): Promise<LarkBindStatus> {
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
  const body = (data.body || {}) as LarkBindStatus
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
 * Open Lark OAuth in a popup.
 * Uses Vite oauth proxy so Authorization Bearer reaches mid-tier /oauth/start,
 * then follows Location (302) via window.open — never fetch-follow as JSON API.
 */
export async function openLarkBindPopup(
  base: string,
  mcpToken: string,
  userId: string,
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
    throw new Error(data.error || '无法获取 Lark 授权地址（oauth/start）')
  }
  const popup = window.open(location, 'kingwork-lark-oauth', 'width=720,height=720')
  return popup
}

export async function unbindLark(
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
export async function waitForLarkBind(
  base: string,
  mcpToken: string,
  userId: string,
  opts?: { popup?: Window | null; timeoutMs?: number; intervalMs?: number },
): Promise<LarkBindStatus> {
  const timeoutMs = opts?.timeoutMs ?? 180_000
  const intervalMs = opts?.intervalMs ?? 2000
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (opts?.popup && opts.popup.closed) {
      return fetchLarkBindStatus(base, mcpToken, userId)
    }
    const status = await fetchLarkBindStatus(base, mcpToken, userId)
    if (status.bound && !status.expired) return status
    await new Promise((r) => setTimeout(r, intervalMs))
  }
  return fetchLarkBindStatus(base, mcpToken, userId)
}

export function describeLarkBindStatus(s: LarkBindStatus | null): string {
  if (!s) return '未知'
  if (s.bound && !s.expired) return '已绑定'
  if (s.bound && s.expired) return '已过期'
  return '未绑定'
}
