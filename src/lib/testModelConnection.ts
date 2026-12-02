import type { ModelConfig } from './modelConfig'

export type TestConnectionResult =
  | { ok: true; message: string; sample?: string }
  | { ok: false; message: string }

/**
 * 经 Vite 开发代理转发，避免浏览器直连 LLM 的 CORS 问题。
 * 生产环境后续再加 Kingwork 本机/服务端代理（不在 Step 2）。
 */
export async function testModelConnection(config: ModelConfig): Promise<TestConnectionResult> {
  if (!config.baseUrl.trim()) {
    return { ok: false, message: '请填写 Base URL' }
  }
  if (!config.apiKey.trim()) {
    return { ok: false, message: '请填写 API Key' }
  }
  if (!config.model.trim()) {
    return { ok: false, message: '请填写模型名' }
  }

  try {
    const res = await fetch('/kingwork-llm-proxy/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: config.baseUrl.replace(/\/$/, ''),
        apiKey: config.apiKey,
        model: config.model,
        messages: [
          {
            role: 'user',
            content: 'Reply with exactly: KINGWORK_OK',
          },
        ],
        temperature: 0,
        max_tokens: 32,
      }),
    })

    const data = (await res.json().catch(() => ({}))) as {
      error?: string | { message?: string }
      choices?: Array<{ message?: { content?: string } }>
    }

    if (!res.ok) {
      const err =
        typeof data.error === 'string'
          ? data.error
          : data.error?.message || `HTTP ${res.status}`
      return { ok: false, message: `连接失败：${err}` }
    }

    const sample = data.choices?.[0]?.message?.content?.trim() || ''
    return {
      ok: true,
      message: '连接成功',
      sample: sample || undefined,
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { ok: false, message: `网络错误：${msg}` }
  }
}
