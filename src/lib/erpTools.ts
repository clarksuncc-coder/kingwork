import {
  erpGetDataScope,
  erpGetMe,
  erpListCustomers,
  erpListOrders,
} from './erpApi'
import { isErpLoggedIn, loadErpConfig, loadErpSession } from './erpConnection'

/** OpenAI-compatible tool definitions for ERP read APIs */
export const ERP_TOOL_DEFINITIONS = [
  {
    type: 'function' as const,
    function: {
      name: 'erp_get_me',
      description:
        '获取当前 ERP 登录身份与数据权限摘要（谁、角色、组织范围）。查询业务数据前可先调用。',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'erp_list_customers',
      description:
        '列出当前用户权限范围内的客户。结果已按 ERP 数据权限过滤，无法看到其他组织客户。',
      parameters: {
        type: 'object',
        properties: {
          page_size: {
            type: 'integer',
            description: '返回条数，默认 20，最大 50',
            minimum: 1,
            maximum: 50,
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'erp_list_orders',
      description:
        '列出当前用户权限范围内的订单。可按状态过滤：draft / submitted / approved。',
      parameters: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['draft', 'submitted', 'approved'],
            description: '订单状态；不传则返回全部状态',
          },
          page_size: {
            type: 'integer',
            description: '返回条数，默认 20，最大 50',
            minimum: 1,
            maximum: 50,
          },
        },
        additionalProperties: false,
      },
    },
  },
]

export type ErpToolName = 'erp_get_me' | 'erp_list_customers' | 'erp_list_orders'

export type ToolExecResult = {
  ok: boolean
  /** JSON string passed back to the model as tool role content */
  content: string
}

function requireSession():
  | { ok: true; baseUrl: string; accessToken: string }
  | { ok: false; content: string } {
  const session = loadErpSession()
  if (!isErpLoggedIn(session) || !session) {
    return {
      ok: false,
      content: JSON.stringify({
        error: 'NOT_LOGGED_IN',
        message: '尚未登录 ERP。请先点左下角头像，用 sales1/sales2 等账号登录后再查询。',
      }),
    }
  }
  const baseUrl = loadErpConfig().baseUrl
  if (!baseUrl) {
    return {
      ok: false,
      content: JSON.stringify({
        error: 'NO_ERP_URL',
        message: '未配置 ERP 融合地址。请到设置 → 数据连接保存 Base URL。',
      }),
    }
  }
  return { ok: true, baseUrl, accessToken: session.accessToken }
}

function clampPageSize(raw: unknown, fallback = 20): number {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n)) return fallback
  return Math.min(50, Math.max(1, Math.floor(n)))
}

export async function executeErpTool(
  name: string,
  argsJson: string,
): Promise<ToolExecResult> {
  let args: Record<string, unknown> = {}
  try {
    args = argsJson?.trim() ? (JSON.parse(argsJson) as Record<string, unknown>) : {}
  } catch {
    return {
      ok: false,
      content: JSON.stringify({ error: 'BAD_ARGS', message: '工具参数不是合法 JSON' }),
    }
  }

  const gate = requireSession()
  if (!gate.ok) return { ok: false, content: gate.content }

  try {
    if (name === 'erp_get_me') {
      const [identity, dataScope] = await Promise.all([
        erpGetMe(gate.baseUrl, gate.accessToken),
        erpGetDataScope(gate.baseUrl, gate.accessToken),
      ])
      return {
        ok: true,
        content: JSON.stringify({ identity, data_scope: dataScope }),
      }
    }

    if (name === 'erp_list_customers') {
      const page = await erpListCustomers(
        gate.baseUrl,
        gate.accessToken,
        clampPageSize(args.page_size),
      )
      return {
        ok: true,
        content: JSON.stringify({
          total: page.total,
          items: page.items.map((c) => ({
            id: c.id,
            code: c.code,
            name: c.name,
            org_name: c.org_name,
            salesperson_name: c.salesperson_name,
          })),
        }),
      }
    }

    if (name === 'erp_list_orders') {
      const status =
        typeof args.status === 'string' && args.status.trim()
          ? args.status.trim()
          : undefined
      const page = await erpListOrders(
        gate.baseUrl,
        gate.accessToken,
        clampPageSize(args.page_size),
        status,
      )
      return {
        ok: true,
        content: JSON.stringify({
          total: page.total,
          items: page.items.map((o) => ({
            id: o.id,
            order_no: o.order_no,
            customer_name: o.customer_name,
            org_name: o.org_name,
            status: o.status,
            amount: o.amount,
            currency: o.currency,
          })),
        }),
      }
    }

    return {
      ok: false,
      content: JSON.stringify({
        error: 'UNKNOWN_TOOL',
        message: `未知工具：${name}`,
      }),
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    return {
      ok: false,
      content: JSON.stringify({ error: 'ERP_CALL_FAILED', message }),
    }
  }
}

export const ERP_SYSTEM_PROMPT = `你是 Kingwork，个人 AI 工作助手。

你可以调用 ERP 只读工具查询业务数据（客户、订单、当前身份）。工具结果已按当前登录用户的数据权限过滤，不要编造未返回的数据。

规则：
- 用户问客户/订单/我是谁/权限范围时，优先调用对应工具，再基于工具结果简洁回答。
- 若工具返回 NOT_LOGGED_IN，明确提示用户先点左下角头像登录 ERP。
- 回答用中文，列表可精简为关键字段；不要输出大段原始 JSON。
- 不要声称能看到其他组织的数据；权限由服务端保证。
- 若提供了 mcp_ 开头的远程 MCP 工具，用户要求 ping/echo 或探测 MCP 时请调用它们。`
