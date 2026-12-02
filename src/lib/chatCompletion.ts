import type { ModelConfig } from './modelConfig'
import { ERP_SYSTEM_PROMPT, ERP_TOOL_DEFINITIONS, executeErpTool } from './erpTools'
import {
  buildMcpSystemHint,
  executeMcpTool,
  isMcpToolName,
  loadOpenAiMcpToolDefs,
} from './mcpTools'
import { listChatReadyConnectors } from './mcpConnection'

export type ToolCall = {
  id: string
  type: 'function'
  function: {
    name: string
    arguments: string
  }
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export type ToolTrace = {
  name: string
  args: string
  resultPreview: string
  ok: boolean
}

export type ChatCompletionResult =
  | { ok: true; content: string; traces: ToolTrace[] }
  | { ok: false; message: string; traces: ToolTrace[] }

type UpstreamChoiceMessage = {
  role?: string
  content?: string | null
  tool_calls?: ToolCall[]
}

type UpstreamResponse = {
  error?: string | { message?: string }
  choices?: Array<{
    finish_reason?: string | null
    message?: UpstreamChoiceMessage
  }>
}

type OpenAiToolDef = {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export function isModelConfigured(config: ModelConfig): boolean {
  return Boolean(config.baseUrl.trim() && config.apiKey.trim() && config.model.trim())
}

function previewJson(raw: string, max = 280): string {
  const compact = raw.replace(/\s+/g, ' ').trim()
  if (compact.length <= max) return compact
  return `${compact.slice(0, max)}…`
}

async function callChatCompletions(
  config: ModelConfig,
  messages: ChatMessage[],
  tools: OpenAiToolDef[] | null,
): Promise<{ ok: true; message: UpstreamChoiceMessage } | { ok: false; message: string }> {
  const body: Record<string, unknown> = {
    baseUrl: config.baseUrl.replace(/\/$/, ''),
    apiKey: config.apiKey,
    model: config.model,
    messages,
    temperature: tools ? 0.2 : 0.7,
    max_tokens: 2048,
  }
  if (tools?.length) {
    body.tools = tools
    body.tool_choice = 'auto'
  }

  const res = await fetch('/kingwork-llm-proxy/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  const data = (await res.json().catch(() => ({}))) as UpstreamResponse

  if (!res.ok) {
    const err =
      typeof data.error === 'string'
        ? data.error
        : data.error?.message || `HTTP ${res.status}`
    return { ok: false, message: `调用失败：${err}` }
  }

  const message = data.choices?.[0]?.message
  if (!message) {
    return { ok: false, message: '模型返回为空' }
  }
  return { ok: true, message }
}

async function executeAnyTool(
  name: string,
  argsJson: string,
): Promise<{ ok: boolean; content: string }> {
  if (isMcpToolName(name)) {
    return executeMcpTool(name, argsJson)
  }
  return executeErpTool(name, argsJson)
}

/** 无工具的单轮补全（设置页测试等仍可用） */
export async function createChatCompletion(
  config: ModelConfig,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
): Promise<ChatCompletionResult> {
  if (!isModelConfigured(config)) {
    return { ok: false, message: '请先在「设置 → 模型与 API」中配置并保存', traces: [] }
  }
  try {
    const result = await callChatCompletions(config, messages, null)
    if (!result.ok) return { ok: false, message: result.message, traces: [] }
    const content = result.message.content?.trim()
    if (!content) return { ok: false, message: '模型返回为空', traces: [] }
    return { ok: true, content, traces: [] }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { ok: false, message: `网络错误：${msg}`, traces: [] }
  }
}

/**
 * 对话主路径：OpenAI 兼容 tool-calling 循环。
 * ERP 工具 +（可选）远程 MCP 工具一并下发；按前缀分发执行。
 */
export async function runChatWithTools(
  config: ModelConfig,
  userAndAssistantHistory: Array<{ role: 'user' | 'assistant'; content: string }>,
  options?: {
    maxRounds?: number
    onTrace?: (trace: ToolTrace) => void
  },
): Promise<ChatCompletionResult> {
  if (!isModelConfigured(config)) {
    return { ok: false, message: '请先在「设置 → 模型与 API」中配置并保存', traces: [] }
  }

  const readyConnectors = listChatReadyConnectors()
  const mcpTools = readyConnectors.length ? await loadOpenAiMcpToolDefs() : []
  const tools: OpenAiToolDef[] = [...ERP_TOOL_DEFINITIONS, ...mcpTools]

  const systemPrompt =
    ERP_SYSTEM_PROMPT + (mcpTools.length > 0 ? `\n${buildMcpSystemHint(readyConnectors)}` : '')

  const maxRounds = options?.maxRounds ?? 6
  const traces: ToolTrace[] = []
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...userAndAssistantHistory.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  ]

  try {
    for (let round = 0; round < maxRounds; round += 1) {
      const result = await callChatCompletions(config, messages, tools)
      if (!result.ok) {
        return { ok: false, message: result.message, traces }
      }

      const { message } = result
      const toolCalls = message.tool_calls?.filter((t) => t?.function?.name) ?? []

      if (toolCalls.length === 0) {
        const content = message.content?.trim()
        if (!content) {
          return { ok: false, message: '模型返回为空', traces }
        }
        return { ok: true, content, traces }
      }

      messages.push({
        role: 'assistant',
        content: message.content ?? null,
        tool_calls: toolCalls,
      })

      for (const call of toolCalls) {
        const exec = await executeAnyTool(call.function.name, call.function.arguments || '{}')
        const trace: ToolTrace = {
          name: call.function.name,
          args: call.function.arguments || '{}',
          resultPreview: previewJson(exec.content),
          ok: exec.ok,
        }
        traces.push(trace)
        options?.onTrace?.(trace)

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: exec.content,
        })
      }
    }

    return {
      ok: false,
      message: `工具调用轮次过多（>${maxRounds}），已中止。请换种问法重试。`,
      traces,
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { ok: false, message: `网络错误：${msg}`, traces }
  }
}
