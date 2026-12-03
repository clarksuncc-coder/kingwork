import type { Connect, Plugin } from 'vite'

/**
 * Dev proxy for mid-tier per-user OAuth (CORS + Bearer).
 * Any connector with userBinding uses the same paths.
 * Browser → POST /kingwork-oauth-proxy → mid-tier /oauth/*
 * /kingwork-lark-oauth-proxy remains as an alias.
 *
 * Actions:
 * - status → GET  {base}/oauth/status?user_id=
 * - start  → GET  {base}/oauth/start?user_id=  (redirect:manual → return Location)
 * - unbind → POST {base}/oauth/unbind?user_id=
 */

type OauthProxyBody = {
  base?: string
  authToken?: string
  action?: 'status' | 'start' | 'unbind'
  userId?: string
}

async function readJson(req: Connect.IncomingMessage): Promise<OauthProxyBody> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return {}
  return JSON.parse(raw) as OauthProxyBody
}

function sendJson(res: Connect.ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

function normalizeBase(base: string): string {
  return base.trim().replace(/\/$/, '')
}

function isOauthProxyPath(url: string): boolean {
  return url.startsWith('/kingwork-oauth-proxy') || url.startsWith('/kingwork-lark-oauth-proxy')
}

export function kingworkOauthProxy(): Plugin {
  return {
    name: 'kingwork-oauth-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || ''
        if (!isOauthProxyPath(url)) {
          next()
          return
        }

        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method not allowed' })
          return
        }

        try {
          const body = await readJson(req)
          const base = normalizeBase(body.base || '')
          const token = (body.authToken || '').trim()
          const userId = String(body.userId || '').trim()
          const action = body.action

          if (!base) {
            sendJson(res, 400, { error: 'base 必填（中台 origin，不含 /mcp）' })
            return
          }
          if (!token) {
            sendJson(res, 400, { error: 'authToken 必填（MCP_AUTH_TOKEN / Bearer）' })
            return
          }
          if (!userId) {
            sendJson(res, 400, { error: 'userId 必填' })
            return
          }
          if (action !== 'status' && action !== 'start' && action !== 'unbind') {
            sendJson(res, 400, { error: 'action 须为 status | start | unbind' })
            return
          }

          const authHeaders = {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          }

          if (action === 'status') {
            const target = `${base}/oauth/status?user_id=${encodeURIComponent(userId)}`
            const upstream = await fetch(target, { headers: authHeaders })
            const text = await upstream.text()
            let parsed: unknown = null
            try {
              parsed = text ? JSON.parse(text) : null
            } catch {
              parsed = { raw: text }
            }
            sendJson(res, 200, {
              ok: upstream.ok,
              status: upstream.status,
              body: parsed,
            })
            return
          }

          if (action === 'unbind') {
            const target = `${base}/oauth/unbind?user_id=${encodeURIComponent(userId)}`
            const upstream = await fetch(target, {
              method: 'POST',
              headers: {
                ...authHeaders,
                'Content-Type': 'application/json',
              },
              body: '{}',
            })
            const text = await upstream.text()
            let parsed: unknown = null
            try {
              parsed = text ? JSON.parse(text) : null
            } catch {
              parsed = { raw: text }
            }
            sendJson(res, 200, {
              ok: upstream.ok,
              status: upstream.status,
              body: parsed,
            })
            return
          }

          // start: do not follow redirect; return Location for window.open
          const startUrl = `${base}/oauth/start?user_id=${encodeURIComponent(userId)}`
          const upstream = await fetch(startUrl, {
            method: 'GET',
            headers: authHeaders,
            redirect: 'manual',
          })

          const location =
            upstream.headers.get('location') || upstream.headers.get('Location') || undefined

          // Some servers return 200 + JSON { bindUrl } instead of 302
          let bodyParsed: unknown = null
          const text = await upstream.text().catch(() => '')
          if (text) {
            try {
              bodyParsed = JSON.parse(text)
            } catch {
              bodyParsed = { raw: text }
            }
          }

          const bindUrlFromBody =
            bodyParsed && typeof bodyParsed === 'object' && 'bindUrl' in (bodyParsed as object)
              ? String((bodyParsed as { bindUrl?: string }).bindUrl || '')
              : ''

          const resolved = location || bindUrlFromBody
          if (!resolved && upstream.status >= 400) {
            sendJson(res, 200, {
              ok: false,
              status: upstream.status,
              body: bodyParsed,
              error:
                (bodyParsed &&
                typeof bodyParsed === 'object' &&
                'detail' in (bodyParsed as object)
                  ? String((bodyParsed as { detail?: string }).detail)
                  : '') || `oauth/start HTTP ${upstream.status}`,
            })
            return
          }

          sendJson(res, 200, {
            ok: Boolean(resolved),
            status: upstream.status,
            location: resolved || undefined,
            body: bodyParsed,
            error: resolved ? undefined : 'oauth/start 未返回 Location / bindUrl',
          })
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e)
          sendJson(res, 502, { error: `OAuth 代理失败：${message}` })
        }
      })
    },
  }
}
