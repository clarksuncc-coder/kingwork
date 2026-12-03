import { useCallback, useEffect, useState } from 'react'
import {
  connectorAuthToken,
  connectorLabel,
  describeUserBindStatus,
  fetchUserBindStatus,
  getMidtierBase,
  openUserBindPopup,
  unbindUser,
  waitForUserBind,
  type UserBindStatus,
} from '../lib/userBinding'
import { isErpLoggedIn, loadErpSession } from '../lib/erpConnection'
import type { McpConnector } from '../lib/mcpConnection'
import { onErpSessionChanged } from '../lib/erpSessionEvents'

type Props = {
  connector: McpConnector
  /** compact = user menu row; full = settings panel */
  variant?: 'full' | 'compact'
}

function oauthWindowName(code: string): string {
  const safe = code.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 40) || 'connector'
  return `kingwork-oauth-${safe}`
}

export function UserBindControls({ connector, variant = 'full' }: Props) {
  const [status, setStatus] = useState<UserBindStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [sessionTick, setSessionTick] = useState(0)

  const session = loadErpSession()
  const loggedIn = isErpLoggedIn(session)
  const userId = loggedIn && session ? String(session.identity.id) : null
  const label = connectorLabel(connector)
  const token = connectorAuthToken(connector)

  useEffect(() => onErpSessionChanged(() => setSessionTick((n) => n + 1)), [])

  const refresh = useCallback(async () => {
    if (!connector.userBinding || !userId || !token) {
      setStatus(null)
      return
    }
    try {
      const base = getMidtierBase(connector)
      const next = await fetchUserBindStatus(base, token, userId)
      setStatus(next)
      setMsg(null)
    } catch (e) {
      setStatus(null)
      setMsg(e instanceof Error ? e.message : String(e))
    }
  }, [connector, userId, token, sessionTick])

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function onBind() {
    if (!userId) {
      setMsg('请先登录 ERP')
      return
    }
    if (!token) {
      setMsg('请先填写连接器 MCP Bearer（MCP_AUTH_TOKEN）并保存')
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      const base = getMidtierBase(connector)
      const popup = await openUserBindPopup(base, token, userId, oauthWindowName(connector.code))
      setMsg(`请在弹出窗口完成${label}授权…`)
      const next = await waitForUserBind(base, token, userId, { popup })
      setStatus(next)
      setMsg(next.bound && !next.expired ? `${label}绑定成功` : '授权窗口已关闭；若仍未绑定请重试')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function onUnbind() {
    if (!userId || !token) return
    if (!confirm(`确定解绑当前用户的${label}？解绑后调用工具将返回未绑定。`)) return
    setBusy(true)
    setMsg(null)
    try {
      const base = getMidtierBase(connector)
      await unbindUser(base, token, userId)
      await refresh()
      setMsg('已解绑')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (!connector.userBinding) return null

  const statusLabel = describeUserBindStatus(status)
  const boundOk = Boolean(status?.bound && !status?.expired)
  const expired = Boolean(status?.bound && status?.expired)

  if (variant === 'compact') {
    return (
      <div className="user-bind-compact">
        <div className="user-meta">
          {label}：{loggedIn ? statusLabel : '需先登录'}
          {userId ? ` · uid ${userId}` : ''}
        </div>
        {loggedIn ? (
          <div className="form-actions" style={{ marginTop: 6 }}>
            <button type="button" className="btn tiny" disabled={busy || !token} onClick={() => void onBind()}>
              {boundOk ? '重新绑定' : `绑定${label}`}
            </button>
            {boundOk || expired ? (
              <button type="button" className="btn tiny" disabled={busy} onClick={() => void onUnbind()}>
                解绑
              </button>
            ) : null}
            <button type="button" className="btn tiny" disabled={busy} onClick={() => void refresh()}>
              刷新
            </button>
          </div>
        ) : null}
        {msg ? <div className="user-login-error">{msg}</div> : null}
      </div>
    )
  }

  return (
    <div className="user-bind-panel">
      <p className="field-section">当前用户的{label}绑定</p>
      <p className="muted" style={{ marginTop: 0 }}>
        连接器 URL / Bearer 全公司共用；视野按 ERP 用户隔离。个人访问凭证留在中台，不要写入 Headers。
      </p>
      {!loggedIn ? (
        <div className="result bad">请先通过左下角登录 ERP，再绑定{label}。</div>
      ) : (
        <>
          <div className="user-bind-status-row">
            <span>
              用户 id：<code>{userId}</code>
            </span>
            <span className={`tag ${boundOk ? 'ok' : ''}`}>{statusLabel}</span>
            {status?.expiresAt ? <span className="muted">过期：{status.expiresAt}</span> : null}
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="btn primary"
              disabled={busy || !token}
              onClick={() => void onBind()}
            >
              {busy ? '处理中…' : boundOk ? `重新绑定${label}` : `绑定${label}`}
            </button>
            {boundOk || expired ? (
              <button type="button" className="btn" disabled={busy} onClick={() => void onUnbind()}>
                解绑我的{label}
              </button>
            ) : null}
            <button type="button" className="btn" disabled={busy} onClick={() => void refresh()}>
              刷新状态
            </button>
          </div>
        </>
      )}
      {msg ? (
        <div className={boundOk && msg.includes('成功') ? 'result ok' : 'result'}>{msg}</div>
      ) : null}
    </div>
  )
}
