import type { Connect, Plugin } from 'vite'

type ProxyBody = {
  baseUrl?: string
  apiKey?: string
  model?: string
  messages?: unknown[]
  temperature?: number
  max_tokens?: number
  tools?: unknown[]
  tool_choice?: unknown
}

async function readJson(req: Connect.IncomingMessage): Promise<ProxyBody> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return {}
  return JSON.parse(raw) as ProxyBody
}

function sendJson(res: Connect.ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

export function kingworkLlmProxy(): Plugin {
  return {
    name: 'kingwork-llm-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/kingwork-llm-proxy/chat/completions')) {
          next()
          return
        }
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method not allowed' })
          return
        }

        try {
          const body = await readJson(req)
          const baseUrl = (body.baseUrl || '').replace(/\/$/, '')
          const apiKey = body.apiKey || ''
          const model = body.model || ''

          if (!baseUrl || !apiKey || !model) {
            sendJson(res, 400, { error: 'baseUrl、apiKey、model 均为必填' })
            return
          }

          const payload: Record<string, unknown> = {
            model,
            messages: body.messages ?? [{ role: 'user', content: 'ping' }],
            temperature: body.temperature ?? 0.7,
            max_tokens: body.max_tokens ?? 1024,
          }
          if (body.tools?.length) {
            payload.tools = body.tools
            if (body.tool_choice !== undefined) {
              payload.tool_choice = body.tool_choice
            }
          }

          const upstream = await fetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(payload),
          })

          const text = await upstream.text()
          res.statusCode = upstream.status
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(text)
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e)
          sendJson(res, 502, { error: `代理请求失败：${message}` })
        }
      })
    },
  }
}
