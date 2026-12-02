import type { Connect, Plugin } from 'vite'

type RpcBody = {
  url?: string
  authToken?: string
  headers?: Array<{ key?: string; value?: string }>
  rpc?: unknown
  sessionId?: string
  timeoutSec?: number
}

async function readJson(req: Connect.IncomingMessage): Promise<RpcBody> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return {}
  return JSON.parse(raw) as RpcBody
}

function sendJson(res: Connect.ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

function healthUrlFromMcp(mcpUrl: string): string {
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

/** Parse MCP HTTP body: plain JSON or Streamable HTTP SSE (`data: {...}`). */
function parseMcpResponseBody(text: string): unknown {
  const trimmed = text.trim()
  if (!trimmed) return null

  try {
    return JSON.parse(trimmed)
  } catch {
    /* may be SSE */
  }

  // SSE: take the last JSON payload on a data: line
  const dataLines: string[] = []
  for (const line of trimmed.split(/\r?\n/)) {
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trim())
    }
  }
  for (let i = dataLines.length - 1; i >= 0; i--) {
    const chunk = dataLines[i]
    if (!chunk || chunk === '[DONE]') continue
    try {
      return JSON.parse(chunk)
    } catch {
      /* try earlier data line */
    }
  }

  return { raw: text }
}

function buildUpstreamHeaders(body: RpcBody): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  }

  for (const h of body.headers || []) {
    const key = (h.key || '').trim()
    if (!key) continue
    headers[key] = h.value ?? ''
  }

  const token = (body.authToken || '').trim()
  const hasAuth = Object.keys(headers).some((k) => k.toLowerCase() === 'authorization')
  if (token && !hasAuth) {
    headers.Authorization = `Bearer ${token}`
  }

  if (body.sessionId) {
    headers['Mcp-Session-Id'] = body.sessionId
  }

  return headers
}

export function kingworkMcpProxy(): Plugin {
  return {
    name: 'kingwork-mcp-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || ''

        if (url.startsWith('/kingwork-mcp-proxy/health')) {
          if (req.method !== 'GET') {
            sendJson(res, 405, { error: 'Method not allowed' })
            return
          }
          try {
            const q = new URL(url, 'http://127.0.0.1').searchParams
            const base = (q.get('base') || '').trim()
            if (!base) {
              sendJson(res, 400, { error: '缺少 base（MCP URL）' })
              return
            }
            const healthUrl = healthUrlFromMcp(base)
            const upstream = await fetch(healthUrl)
            const text = await upstream.text()
            res.statusCode = upstream.status
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(text || JSON.stringify({ status: upstream.ok ? 'ok' : 'error' }))
          } catch (e) {
            const message = e instanceof Error ? e.message : String(e)
            sendJson(res, 502, { error: `健康检查失败：${message}` })
          }
          return
        }

        if (!url.startsWith('/kingwork-mcp-proxy')) {
          next()
          return
        }

        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method not allowed' })
          return
        }

        try {
          const body = await readJson(req)
          const mcpUrl = (body.url || '').trim()
          if (!mcpUrl) {
            sendJson(res, 400, { error: 'url 必填' })
            return
          }
          if (body.rpc === undefined) {
            sendJson(res, 400, { error: 'rpc 必填' })
            return
          }

          const headers = buildUpstreamHeaders(body)
          const hasAuth = Object.keys(headers).some(
            (k) => k.toLowerCase() === 'authorization' && headers[k].trim(),
          )
          if (!hasAuth) {
            sendJson(res, 400, { error: '需要 authToken 或 Headers 中的 Authorization' })
            return
          }

          const timeoutMs = Math.min(600, Math.max(1, body.timeoutSec || 60)) * 1000
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), timeoutMs)

          let upstream: Response
          try {
            upstream = await fetch(mcpUrl, {
              method: 'POST',
              headers,
              body: JSON.stringify(body.rpc),
              signal: controller.signal,
            })
          } finally {
            clearTimeout(timer)
          }

          const sessionId = upstream.headers.get('mcp-session-id')
          const text = await upstream.text()
          const parsed = parseMcpResponseBody(text)

          sendJson(res, upstream.status, {
            ok: upstream.ok,
            status: upstream.status,
            sessionId: sessionId || undefined,
            body: parsed,
            contentType: upstream.headers.get('content-type') || undefined,
          })
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e)
          const aborted = message.includes('abort')
          sendJson(res, 502, {
            error: aborted ? 'MCP 请求超时' : `MCP 代理失败：${message}`,
          })
        }
      })
    },
  }
}
