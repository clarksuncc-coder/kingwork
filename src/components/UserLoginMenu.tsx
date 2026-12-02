import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { LarkBindControls } from './LarkBindControls'
import { erpHealth, loginWithErpAccount } from '../lib/erpApi'
import {
  clearErpSession,
  isErpLoggedIn,
  loadErpConfig,
  loadErpSession,
  saveErpSession,
  type ErpSession,
} from '../lib/erpConnection'
import { notifyErpSessionChanged, onErpSessionChanged } from '../lib/erpSessionEvents'
import { findLarkConnector } from '../lib/larkBinding'
import { clearMcpClientCache } from '../lib/mcpClient'

const DEMO_ACCOUNTS = [
  { username: 'sales1', password: 'sales123', label: 'sales1 · 华东' },
  { username: 'sales2', password: 'sales123', label: 'sales2 · 华南' },
  { username: 'admin', password: 'admin123', label: 'admin · 全部' },
] as const

export function UserLoginMenu() {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState<ErpSession | null>(() => loadErpSession())
  const [username, setUsername] = useState('sales1')
  const [password, setPassword] = useState('sales123')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    return onErpSessionChanged(() => setSession(loadErpSession()))
  }, [])

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const loggedIn = isErpLoggedIn(session)
  const userName = session?.identity.name || '点击登录'
  const userMeta = loggedIn && session
    ? `${session.identity.role} · ${session.dataScope.org_name || session.dataScope.scope_type}`
    : '使用 ERP 账号'

  async function onLogin() {
    setBusy(true)
    setError(null)
    try {
      const baseUrl = loadErpConfig().baseUrl
      if (!baseUrl) {
        throw new Error('请先在设置 → 数据连接中配置并保存 ERP 融合地址')
      }
      const healthy = await erpHealth(baseUrl)
      if (!healthy) {
        throw new Error(`无法访问 ${baseUrl}/health，请确认 mini_erp 已启动，且设置里融合地址正确`)
      }
      const next = await loginWithErpAccount(baseUrl, username, password)
      saveErpSession(next)
      setSession(next)
      clearMcpClientCache()
      notifyErpSessionChanged()
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function onLogout() {
    clearErpSession()
    setSession(null)
    clearMcpClientCache()
    notifyErpSessionChanged()
    setError(null)
  }

  function onSwitchAccount() {
    clearErpSession()
    setSession(null)
    clearMcpClientCache()
    notifyErpSessionChanged()
    setError(null)
    // 留在弹层，直接选下一个账号登录
  }

  return (
    <div className="user-menu-root" ref={rootRef}>
      {open ? (
        <div className="user-popover">
          {loggedIn && session ? (
            <>
              <div className="user-popover-head">
                <div className="user-name">{session.identity.name}</div>
                <div className="user-meta">
                  {session.identity.username} · {session.identity.role}
                </div>
                <div className="user-meta">
                  {session.dataScope.org_name || session.dataScope.scope_type}
                </div>
              </div>
              <div className="user-popover-org muted">🏢 Kingwork · ERP 会话</div>
              <Link
                to="/points"
                className="user-popover-item"
                onClick={() => setOpen(false)}
              >
                点数用量
              </Link>
              <Link
                to="/settings"
                className="user-popover-item"
                onClick={() => setOpen(false)}
              >
                设置
              </Link>
              <button type="button" className="user-popover-item muted" disabled>
                主题 · 浅色（占位）
              </button>
              <button type="button" className="user-popover-item muted" disabled>
                隐私协议（占位）
              </button>
              <Link
                to="/enterprise"
                className="user-popover-item"
                onClick={() => setOpen(false)}
              >
                企业配置
              </Link>
              <button type="button" className="user-popover-item muted" disabled>
                数据云设置（占位）
              </button>
              <button type="button" className="user-popover-item muted" disabled>
                检查更新（占位）
              </button>
              {(() => {
                const lark = findLarkConnector()
                return lark ? (
                  <div className="user-popover-lark">
                    <LarkBindControls connector={lark} variant="compact" />
                  </div>
                ) : (
                  <div className="user-meta" style={{ padding: '4px 12px 8px' }}>
                    Lark：未配置连接器（设置 → 开发配置 → 连接器）
                  </div>
                )
              })()}
              <button type="button" className="user-popover-item" onClick={onSwitchAccount}>
                切换账号
              </button>
              <button type="button" className="user-popover-item" onClick={onLogout}>
                退出登录
              </button>
            </>
          ) : (
            <>
              <div className="user-popover-head">
                <div className="user-name">ERP 账号登录</div>
                <div className="user-meta">
                  系统融合地址见{' '}
                  <Link to="/settings" onClick={() => setOpen(false)}>
                    设置 → 开发配置 → 数据连接
                  </Link>
                </div>
              </div>
              <div className="user-login-form">
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="用户名"
                  autoComplete="username"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="密码"
                  autoComplete="current-password"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void onLogin()
                  }}
                />
                <div className="demo-row compact">
                  {DEMO_ACCOUNTS.map((a) => (
                    <button
                      key={a.username}
                      type="button"
                      className="btn tiny"
                      onClick={() => {
                        setUsername(a.username)
                        setPassword(a.password)
                        setError(null)
                      }}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
                {error ? <div className="user-login-error">{error}</div> : null}
                <button
                  type="button"
                  className="btn primary"
                  style={{ width: '100%' }}
                  disabled={busy}
                  onClick={() => void onLogin()}
                >
                  {busy ? '登录中…' : '登录'}
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}

      <div className="userbar">
        <button
          type="button"
          className="user-chip buttonish"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          <span className="avatar">{loggedIn ? userName.slice(0, 1) : '?'}</span>
          <div className="user-chip-text">
            <div className="user-name">{userName}</div>
            <div className="user-meta">{userMeta}</div>
          </div>
          {loggedIn ? <span className="user-trial">试用</span> : null}
        </button>
        <Link to="/artifact" className="icon-btn artifact-btn" title="知识库 / 成果">
          📚
        </Link>
      </div>
    </div>
  )
}
