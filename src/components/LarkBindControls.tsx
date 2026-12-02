import { useCallback, useEffect, useState } from 'react'
import {
  describeLarkBindStatus,
  fetchLarkBindStatus,
  getLarkMidtierBase,
  openLarkBindPopup,
  unbindLark,
  waitForLarkBind,
  type LarkBindStatus,
} from '../lib/larkBinding'
import { isErpLoggedIn, loadErpSession } from '../lib/erpConnection'
import { isLarkConnector, type McpConnector } from '../lib/mcpConnection'
import { onErpSessionChanged } from '../lib/erpSessionEvents'

type Props = {
  connector: McpConnector
  /** compact = user menu row; full = settings panel */
  variant?: 'full' | 'compact'
}

export function LarkBindControls({ connector, variant = 'full' }: Props) {
  const [status, setStatus] = useState<LarkBindStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [sessionTick, setSessionTick] = useState(0)

  const session = loadErpSession()
  const loggedIn = isErpLoggedIn(session)
  const userId = loggedIn && session ? String(session.identity.id) : null

  useEffect(() => onErpSessionChanged(() => setSessionTick((n) => n + 1)), [])

  const refresh = useCallback(async () => {
    if (!isLarkConnector(connector) || !userId || !connector.authToken.trim()) {
      setStatus(null)
      return
    }
    try {
      const base = getLarkMidtierBase(connector)
      const next = await fetchLarkBindStatus(base, connector.authToken, userId)
      setStatus(next)
      setMsg(null)
    } catch (e) {
      setStatus(null)
      setMsg(e instanceof Error ? e.message : String(e))
    }
  }, [connector, userId, sessionTick])

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function onBind() {
    if (!userId) {
      setMsg('请先登录 ERP')
      return
    }
    if (!connector.authToken.trim()) {
      setMsg('请先填写连接器 MCP Bearer（MCP_AUTH_TOKEN）并保存')
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      const base = getLarkMidtierBase(connector)
      const popup = await openLarkBindPopup(base, connector.authToken, userId)
      setMsg('请在弹出窗口完成 Lark 授权…')
      const next = await waitForLarkBind(base, connector.authToken, userId, { popup })
      setStatus(next)
      setMsg(
        next.bound && !next.expired
          ? 'Lark 绑定成功'
          : '授权窗口已关闭；若仍未绑定请重试',
      )
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function onUnbind() {
    if (!userId) return
    if (!confirm('确定解绑当前用户的 Lark？解绑后调用工具将返回未绑定。')) return
    setBusy(true)
    setMsg(null)
    try {
      const base = getLarkMidtierBase(connector)
      await unbindLark(base, connector.authToken, userId)
      await refresh()
      setMsg('已解绑')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (!isLarkConnector(connector)) return null

  const label = describeLarkBindStatus(status)
  const boundOk = Boolean(status?.bound && !status?.expired)
  const expired = Boolean(status?.bound && status?.expired)

  if (variant === 'compact') {
    return (
      <div className="lark-bind-compact">
        <div className="user-meta">
          Lark：{loggedIn ? label : '需先登录'}
          {userId ? ` · uid ${userId}` : ''}
        </div>
        {loggedIn ? (
          <div className="form-actions" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="btn tiny"
              disabled={busy || !connector.authToken.trim()}
              onClick={() => void onBind()}
            >
              {boundOk ? '重新绑定' : '绑定 Lark'}
            </button>
            {boundOk || expired ? (
              <button
                type="button"
                className="btn tiny"
                disabled={busy}
                onClick={() => void onUnbind()}
              >
                解绑
              </button>
            ) : null}
            <button
              type="button"
              className="btn tiny"
              disabled={busy}
              onClick={() => void refresh()}
            >
              刷新
            </button>
          </div>
        ) : null}
        {msg ? <div className="user-login-error">{msg}</div> : null}
      </div>
    )
  }

  return (
    <div className="lark-bind-panel">
      <p className="field-section">当前用户的 Lark 绑定</p>
      <p className="muted" style={{ marginTop: 0 }}>
        连接器 URL / Bearer 全公司共用；Lark 视野按 ERP 用户隔离。勿把 USER_ACCESS_TOKEN 写入
        Headers。
      </p>
      {!loggedIn ? (
        <div className="result bad">请先通过左下角登录 ERP，再绑定 Lark。</div>
      ) : (
        <>
          <div className="lark-bind-status-row">
            <span>
              用户 id：<code>{userId}</code>
            </span>
            <span className={`tag ${boundOk ? 'ok' : expired ? '' : ''}`}>
              {label}
            </span>
            {status?.expiresAt ? (
              <span className="muted">过期：{status.expiresAt}</span>
            ) : null}
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="btn primary"
              disabled={busy || !connector.authToken.trim()}
              onClick={() => void onBind()}
            >
              {busy ? '处理中…' : boundOk ? '重新绑定 Lark' : '绑定 Lark'}
            </button>
            {boundOk || expired ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void onUnbind()}
              >
                解绑我的 Lark
              </button>
            ) : null}
            <button type="button" className="btn" disabled={busy} onClick={() => void refresh()}>
              刷新状态
            </button>
          </div>
        </>
      )}
      {msg ? <div className={boundOk && msg.includes('成功') ? 'result ok' : 'result'}>{msg}</div> : null}
    </div>
  )
}
