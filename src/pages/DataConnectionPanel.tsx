import { useState } from 'react'
import { erpHealth } from '../lib/erpApi'
import {
  DEFAULT_ERP_CONFIG,
  loadErpConfig,
  saveErpConfig,
  type ErpConnectionConfig,
} from '../lib/erpConnection'

export function DataConnectionPanel() {
  const [config, setConfig] = useState<ErpConnectionConfig>(() => loadErpConfig())
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  function onSave() {
    saveErpConfig(config)
    setConfig(loadErpConfig())
    setMessage({ ok: true, text: '已保存 ERP 融合地址。请到左下角用 ERP 账号登录。' })
  }

  async function onTestFusion() {
    setBusy(true)
    setMessage(null)
    try {
      saveErpConfig(config)
      const baseUrl = loadErpConfig().baseUrl
      const ok = await erpHealth(baseUrl)
      if (!ok) {
        throw new Error(`融合探测失败：无法访问 ${baseUrl}/health`)
      }
      setMessage({
        ok: true,
        text: `融合可用：${baseUrl} 已连通。用户登录请点左下角头像。`,
      })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h2>数据连接 · ERP 融合</h2>
      <p className="muted">
        这里只配置<strong>连哪套 ERP</strong>（系统级融合）。账号登录在<strong>左下角</strong>完成，登录后会话即该用户权限。
      </p>

      <div className="form-card">
        <div className="form-grid">
          <label className="field">
            <span>ERP Base URL</span>
            <input
              value={config.baseUrl}
              onChange={(e) => {
                setConfig({ baseUrl: e.target.value })
                setMessage(null)
              }}
              placeholder="http://127.0.0.1:8787"
              autoComplete="off"
            />
          </label>
        </div>

        <div className="form-actions">
          <button type="button" className="btn" onClick={onSave}>
            保存融合地址
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void onTestFusion()}>
            {busy ? '探测中…' : '测试融合连通'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setConfig({ ...DEFAULT_ERP_CONFIG })
              setMessage(null)
            }}
          >
            恢复默认
          </button>
        </div>

        {message ? (
          <div className={message.ok ? 'result ok' : 'result bad'}>{message.text}</div>
        ) : null}
      </div>

      <p className="muted foot-note">
        目标形态：ERP SSO 登录后跳转 Kingwork。V1 用左下角账号密码模拟同一身份通道。
      </p>
    </div>
  )
}
