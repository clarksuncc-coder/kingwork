import {
  isLikelyWriteTool,
  listChatReadyConnectors,
  type McpConnector,
} from './mcpConnection'
import {
  endpointFromConnector,
  formatMcpCallResult,
  McpClientError,
  mcpCallTool,
  type McpToolInfo,
} from './mcpClient'
import { notifyUserBindRequired } from './userBindEvents'

export const MCP_TOOL_PREFIX = 'mcp_'

type OpenAiToolDef = {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export function toolPrefixForCode(code: string): string {
  return `${MCP_TOOL_PREFIX}${code}_`
}

export function toOpenAiToolsForConnector(connector: McpConnector): OpenAiToolDef[] {
  const prefix = toolPrefixForCode(connector.code)
  return connector.tools
    .filter((t) => t.name && t.name !== 'unknown')
    .filter((t) => t.enabled)
    .filter((t) => !t.likelyWrite || connector.allowWrites)
    .map((t) => ({
      type: 'function' as const,
      function: {
        name: `${prefix}${t.name}`,
        description:
          `[${connector.name}] ${t.description || t.name}`.slice(0, 350) ||
          `远程 MCP 工具 ${t.name}（连接器 ${connector.code}）`,
        parameters: (t.inputSchema && typeof t.inputSchema === 'object'
          ? t.inputSchema
          : { type: 'object', properties: {} }) as Record<string, unknown>,
      },
    }))
}

export async function loadOpenAiMcpToolDefs(): Promise<OpenAiToolDef[]> {
  const ready = listChatReadyConnectors()
  return ready.flatMap((c) => toOpenAiToolsForConnector(c))
}

export function isMcpToolName(name: string): boolean {
  return name.startsWith(MCP_TOOL_PREFIX)
}

function resolveConnectorAndRemoteTool(
  openaiName: string,
): { connector: McpConnector; remoteName: string } | null {
  if (!isMcpToolName(openaiName)) return null
  const rest = openaiName.slice(MCP_TOOL_PREFIX.length)
  const ready = listChatReadyConnectors()
  // Longest code match first
  const sorted = [...ready].sort((a, b) => b.code.length - a.code.length)
  for (const c of sorted) {
    const prefix = `${c.code}_`
    if (rest.startsWith(prefix)) {
      return { connector: c, remoteName: rest.slice(prefix.length) }
    }
  }
  return null
}

export async function executeMcpTool(
  name: string,
  argsJson: string,
): Promise<{ ok: boolean; content: string }> {
  const resolved = resolveConnectorAndRemoteTool(name)
  if (!resolved) {
    return {
      ok: false,
      content: JSON.stringify({
        error: 'MCP_TOOL_NOT_FOUND',
        message: `未找到连接器工具：${name}。请到设置 → 连接器管理启用并测通。`,
      }),
    }
  }

  const { connector, remoteName } = resolved
  const toolMeta = connector.tools.find((t) => t.name === remoteName)
  if (toolMeta && !toolMeta.enabled) {
    return {
      ok: false,
      content: JSON.stringify({
        error: 'TOOL_DISABLED',
        message: `工具 ${remoteName} 已在连接器白名单中关闭`,
      }),
    }
  }
  if (toolMeta?.likelyWrite && !connector.allowWrites) {
    return {
      ok: false,
      content: JSON.stringify({
        error: 'WRITES_DISABLED',
        message: `写入类工具已关闭。请在连接器「${connector.name}」中打开「允许写入工具」。`,
      }),
    }
  }

  let args: Record<string, unknown> = {}
  try {
    args = argsJson?.trim() ? (JSON.parse(argsJson) as Record<string, unknown>) : {}
  } catch {
    return {
      ok: false,
      content: JSON.stringify({ error: 'BAD_ARGS', message: '工具参数不是合法 JSON' }),
    }
  }

  try {
    const result = await mcpCallTool(remoteName, args, endpointFromConnector(connector))
    return {
      ok: true,
      content: JSON.stringify({
        connector: connector.code,
        tool: remoteName,
        result: (() => {
          try {
            return JSON.parse(formatMcpCallResult(result))
          } catch {
            return formatMcpCallResult(result)
          }
        })(),
      }),
    }
  } catch (e) {
    if (e instanceof McpClientError) {
      if (e.code === 'user_not_bound') {
        const label = connector.name.trim() || connector.code
        notifyUserBindRequired({
          connectorId: connector.id,
          connectorCode: connector.code,
          connectorName: label,
          message: e.message,
          bindUrl: e.bindUrl,
          userId: e.userId,
        })
        return {
          ok: false,
          content: JSON.stringify({
            error: 'user_not_bound',
            message: `请先绑定「${label}」后再调用此工具。可在设置 → 连接器管理，或用户菜单中绑定。`,
            bindUrl: e.bindUrl,
            userId: e.userId,
          }),
        }
      }
      if (e.code === 'kingwork_user_required') {
        return {
          ok: false,
          content: JSON.stringify({
            error: 'kingwork_user_required',
            message: e.message,
          }),
        }
      }
      return {
        ok: false,
        content: JSON.stringify({
          error: 'MCP_CALL_FAILED',
          code: e.code,
          message: e.message,
        }),
      }
    }
    const message = e instanceof Error ? e.message : String(e)
    return {
      ok: false,
      content: JSON.stringify({ error: 'MCP_CALL_FAILED', message }),
    }
  }
}

export function buildMcpSystemHint(connectors: McpConnector[]): string {
  if (!connectors.length) return ''
  const lines = connectors.map((c) => {
    const tools = c.tools
      .filter((t) => t.enabled && (!t.likelyWrite || c.allowWrites))
      .map((t) => `${toolPrefixForCode(c.code)}${t.name}`)
      .slice(0, 8)
    return `- 连接器 ${c.name}（${c.code}）：${tools.join(', ') || '无可用工具'}${
      c.tools.length > 8 ? '…' : ''
    }`
  })
  return `
你还可以调用远程 MCP 连接器工具（名称以 mcp_<编码>_ 开头）：
${lines.join('\n')}
用户提到某个已连接系统时，请调用对应工具后再回答。若工具返回未绑定，请告知用户先完成该连接器的用户绑定。`
}

export function markToolsFromList(tools: McpToolInfo[]): {
  name: string
  description?: string
  inputSchema?: Record<string, unknown>
  enabled: boolean
  likelyWrite: boolean
}[] {
  return tools
    .filter((t) => t.name && t.name !== 'unknown')
    .map((t) => {
      const likelyWrite = isLikelyWriteTool(t.name)
      return {
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        // P2: writes default off
        enabled: !likelyWrite,
        likelyWrite,
      }
    })
}
