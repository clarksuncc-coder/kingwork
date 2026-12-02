import type { ErpDataScope, ErpIdentity, ErpSession } from './erpConnection'

type LoginResponse = {
  access_token: string
  token_type?: string
  user: {
    id: number
    username: string
    display_name: string
    role: string
    scope_type: string
    org_id: number | null
  }
}

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, '')}${path}`
}

async function readError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as {
      detail?: string | { message?: string; error?: string }
      message?: string
      error?: string
    }
    if (typeof data.message === 'string') return data.message
    if (typeof data.error === 'string' && data.error !== 'UNAUTHORIZED') return data.error
    if (typeof data.detail === 'string') return data.detail
    if (data.detail && typeof data.detail === 'object') {
      if (typeof data.detail.message === 'string') return data.detail.message
      if (typeof data.detail.error === 'string') return data.detail.error
    }
  } catch {
    /* ignore */
  }
  return `HTTP ${res.status}`
}

export async function erpHealth(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetch(joinUrl(baseUrl, '/health'))
    return res.ok
  } catch {
    return false
  }
}

export async function erpLogin(
  baseUrl: string,
  username: string,
  password: string,
): Promise<{ accessToken: string; identity: ErpIdentity }> {
  const res = await fetch(joinUrl(baseUrl, '/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: username.trim(),
      password: password.trim(),
    }),
  })
  if (!res.ok) {
    throw new Error(`登录失败：${await readError(res)}（账号：${username.trim() || '空'}）`)
  }
  const data = (await res.json()) as LoginResponse
  return {
    accessToken: data.access_token,
    identity: {
      id: data.user.id,
      username: data.user.username,
      name: data.user.display_name,
      role: data.user.role,
      scope_type: data.user.scope_type,
      org_id: data.user.org_id,
    },
  }
}

export async function erpGetMe(baseUrl: string, accessToken: string): Promise<ErpIdentity> {
  const res = await fetch(joinUrl(baseUrl, '/me'), {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) {
    throw new Error(`获取 /me 失败：${await readError(res)}`)
  }
  return (await res.json()) as ErpIdentity
}

export async function erpGetDataScope(baseUrl: string, accessToken: string): Promise<ErpDataScope> {
  const res = await fetch(joinUrl(baseUrl, '/me/data-scope'), {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) {
    throw new Error(`获取 data-scope 失败：${await readError(res)}`)
  }
  return (await res.json()) as ErpDataScope
}

/** 用 ERP 账号登录 → 建立 Kingwork 会话身份（不是「每个账号绑一次」） */
export async function loginWithErpAccount(
  baseUrl: string,
  username: string,
  password: string,
): Promise<ErpSession> {
  const { accessToken } = await erpLogin(baseUrl, username, password)
  const [identity, dataScope] = await Promise.all([
    erpGetMe(baseUrl, accessToken),
    erpGetDataScope(baseUrl, accessToken),
  ])
  return {
    accessToken,
    identity,
    dataScope,
    loggedInAt: new Date().toISOString(),
  }
}

export async function refreshErpSummary(
  baseUrl: string,
  accessToken: string,
): Promise<Pick<ErpSession, 'identity' | 'dataScope'>> {
  const [identity, dataScope] = await Promise.all([
    erpGetMe(baseUrl, accessToken),
    erpGetDataScope(baseUrl, accessToken),
  ])
  return { identity, dataScope }
}

export type ErpCustomer = {
  id: number
  code: string
  name: string
  org_id: number
  org_name?: string | null
  salesperson_name?: string | null
}

export type ErpOrder = {
  id: number
  order_no: string
  customer_name?: string | null
  org_name?: string | null
  status: string
  amount: number
  currency: string
}

type Page<T> = {
  total: number
  page: number
  page_size: number
  items: T[]
}

export async function erpListCustomers(
  baseUrl: string,
  accessToken: string,
  pageSize = 50,
): Promise<Page<ErpCustomer>> {
  const res = await fetch(joinUrl(baseUrl, `/customers?page=1&page_size=${pageSize}`), {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) {
    throw new Error(`拉取客户失败：${await readError(res)}`)
  }
  return (await res.json()) as Page<ErpCustomer>
}

export async function erpListOrders(
  baseUrl: string,
  accessToken: string,
  pageSize = 50,
  status?: string,
): Promise<Page<ErpOrder>> {
  const qs = new URLSearchParams({
    page: '1',
    page_size: String(pageSize),
  })
  if (status) qs.set('status', status)
  const res = await fetch(joinUrl(baseUrl, `/orders?${qs.toString()}`), {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) {
    throw new Error(`拉取订单失败：${await readError(res)}`)
  }
  return (await res.json()) as Page<ErpOrder>
}

