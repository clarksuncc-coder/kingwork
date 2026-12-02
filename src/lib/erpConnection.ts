export type ErpConnectionConfig = {
  /** 只描述连哪套 ERP，不是某个用户 */
  baseUrl: string
}

/** 当前会话：用 ERP 账号登录后得到，代表「我是谁」 */
export type ErpSession = {
  accessToken: string
  identity: ErpIdentity
  dataScope: ErpDataScope
  loggedInAt: string
}

export type ErpIdentity = {
  id: number
  username: string
  name: string
  role: string
  scope_type: string
  org_id: number | null
}

export type ErpDataScope = {
  scope_type: string
  org_id: number | null
  org_name: string | null
  salesperson_id: number | null
  role: string
}

const CONFIG_KEY = 'kingwork.erpConnection'
const SESSION_KEY = 'kingwork.erpSession'
/** 兼容 Step4 旧键，读一次后迁移 */
const LEGACY_FUSION_KEY = 'kingwork.erpFusion'

export const DEFAULT_ERP_CONFIG: ErpConnectionConfig = {
  baseUrl: 'http://127.0.0.1:8787',
}

export function loadErpConfig(): ErpConnectionConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    if (!raw) return { ...DEFAULT_ERP_CONFIG }
    const parsed = JSON.parse(raw) as Partial<ErpConnectionConfig> & { username?: string; password?: string }
    return {
      baseUrl: (parsed.baseUrl || DEFAULT_ERP_CONFIG.baseUrl).replace(/\/$/, ''),
    }
  } catch {
    return { ...DEFAULT_ERP_CONFIG }
  }
}

export function saveErpConfig(config: ErpConnectionConfig): void {
  localStorage.setItem(
    CONFIG_KEY,
    JSON.stringify({ baseUrl: config.baseUrl.trim().replace(/\/$/, '') }),
  )
}

export function loadErpSession(): ErpSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (raw) return JSON.parse(raw) as ErpSession

    // 迁移旧 fusion
    const legacy = localStorage.getItem(LEGACY_FUSION_KEY)
    if (legacy) {
      const old = JSON.parse(legacy) as {
        accessToken: string
        identity: ErpIdentity
        dataScope: ErpDataScope
        fusedAt?: string
      }
      const session: ErpSession = {
        accessToken: old.accessToken,
        identity: old.identity,
        dataScope: old.dataScope,
        loggedInAt: old.fusedAt || new Date().toISOString(),
      }
      saveErpSession(session)
      localStorage.removeItem(LEGACY_FUSION_KEY)
      return session
    }
    return null
  } catch {
    return null
  }
}

export function saveErpSession(session: ErpSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearErpSession(): void {
  localStorage.removeItem(SESSION_KEY)
  localStorage.removeItem(LEGACY_FUSION_KEY)
}

export function isErpLoggedIn(session: ErpSession | null): boolean {
  return Boolean(session?.accessToken && session.identity && session.dataScope)
}
