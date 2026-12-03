import { useMemo, useState } from 'react'
import { UserBindControls } from '../components/UserBindControls'
import {
  clearMcpClientCache,
  endpointFromConnector,
  McpClientError,
  mcpHealth,
  mcpListTools,
} from '../lib/mcpClient'
import {
  createEmptyConnector,
  createKingworkMcpTemplate,
  createLarkConnectorTemplate,
  deleteMcpConnector,
  loadMcpConnectors,
  type McpConnector,
  type McpHeader,
  upsertMcpConnector,
} from '../lib/mcpConnection'
import { markToolsFromList } from '../lib/mcpTools'
import { notifyUserBindRequired } from '../lib/userBindEvents'

type Draft = McpConnector

const AVATAR_COLORS = ['#7c5cfc', '#00b42a', '#ff7d00', '#3370ff', '#f5319d', '#0fc6c2', '#f77234']

function avatarColor(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]
}

function avatarLetter(name: string): string {
  const trimmed = name.trim()
  return trimmed ? trimmed[0]!.toUpperCase() : '?'
}

export function McpSettingsPanel() {
  const [list, setList] = useState<McpConnector[]>(() => loadMcpConnectors())
  const [editing, setEditing] = useState<Draft | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const codeLocked = useMemo(() => {
    if (!editing || isNew) return false
    return Boolean(editing.testedAt) || list.some((c) => c.id === editing.id)
  }, [editing, isNew, list])

  function refresh() {
    setList(loadMcpConnectors())
  }

  function openCreate(template?: McpConnector) {
    setIsNew(true)
    setEditing(template || createEmptyConnector())
    setMessage(null)
  }

  function openEdit(c: McpConnector) {
    setIsNew(false)
    setEditing({
      ...c,
      headers: c.headers.length ? c.headers.map((h) => ({ ...h })) : [{ key: 'Authorization', value: '' }],
      tools: c.tools.map((t) => ({ ...t })),
    })
    setMessage(null)
  }

  function closeEditor() {
    setEditing(null)
    setIsNew(false)
    setMessage(null)
  }

  function updateHeader(index: number, patch: Partial<McpHeader>) {
    if (!editing) return
    const headers = editing.headers.map((h, i) => (i === index ? { ...h, ...patch } : h))
    setEditing({ ...editing, headers })
  }

  function addHeader() {
    if (!editing) return
    setEditing({ ...editing, headers: [...editing.headers, { key: '', value: '' }] })
  }

  function removeHeader(index: number) {
    if (!editing) return
    setEditing({ ...editing, headers: editing.headers.filter((_, i) => i !== index) })
  }

  function syncAuthHeaderFromToken(token: string, headers: McpHeader[]): McpHeader[] {
    const next = [...headers]
    const idx = next.findIndex((h) => h.key.toLowerCase() === 'authorization')
    const value = token.trim() ? `Bearer ${token.trim()}` : ''
    if (idx >= 0) next[idx] = { ...next[idx], key: 'Authorization', value }
    else if (value) next.unshift({ key: 'Authorization', value })
    return next
  }

  async function onTestAndSave(alsoEnable: boolean) {
    if (!editing) return
    setBusy(true)
    setMessage(null)
    try {
      if (!editing.name.trim()) throw new Error('请填写名称')
      if (!editing.code.trim()) throw new Error('请填写编码')
      if (!editing.url.trim()) throw new Error('请填写服务器地址')

      const draft: McpConnector = {
        ...editing,
        name: editing.name.trim(),
        code: editing.code.trim(),
        url: editing.url.trim().replace(/\/$/, ''),
        headers: syncAuthHeaderFromToken(editing.authToken, editing.headers),
      }

      // Soft health (Lark MCP may not expose /health)
      const healthy = await mcpHealth(draft.url)
      clearMcpClientCache()
      const listed = await mcpListTools(endpointFromConnector(draft))
      if (!listed.length) {
        throw new Error(
          'tools/list 返回空列表。若该连接器按用户绑定：请先完成授权，并确认中台 upstream 在跑、工具列表非空。也可在 Network 里看 /kingwork-mcp-proxy 响应是否仍是未解析的 SSE。',
        )
      }

      // Preserve user toggles for known tools; new tools use markToolsFromList defaults
      const prevByName = new Map(draft.tools.map((t) => [t.name, t]))
      const marked = markToolsFromList(listed).map((t) => {
        const prev = prevByName.get(t.name)
        if (!prev) return t
        return { ...t, enabled: prev.enabled }
      })

      const saved: McpConnector = {
        ...draft,
        tools: marked,
        testedAt: new Date().toISOString(),
        enabled: alsoEnable ? true : draft.enabled,
      }

      const next = upsertMcpConnector(saved)
      setList(next)
      setEditing(saved)
      setIsNew(false)
      setMessage({
        ok: true,
        text: `连接测试通过${healthy ? '（含 /health）' : '（无 /health，已用 tools/list）'}，已获取 ${marked.length} 个工具并保存。写入类工具默认关闭，可在下方白名单开启。`,
      })
    } catch (e) {
      if (e instanceof McpClientError && e.code === 'user_not_bound' && editing) {
        const label = editing.name.trim() || editing.code || '该连接器'
        notifyUserBindRequired({
          connectorId: editing.id,
          connectorCode: editing.code,
          connectorName: label,
          message: e.message,
          bindUrl: e.bindUrl,
          userId: e.userId,
        })
        setMessage({
          ok: false,
          text: `请先绑定「${label}」。可在下方完成授权后重试测通。`,
        })
      } else {
        setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) })
      }
    } finally {
      setBusy(false)
    }
  }

  function onSaveOnly() {
    if (!editing) return
    try {
      if (!editing.name.trim() || !editing.code.trim() || !editing.url.trim()) {
        throw new Error('名称、编码、服务器地址必填')
      }
      if (editing.enabled && !editing.testedAt) {
        throw new Error('启用前请先「测试连接」通过')
      }
      const draft: McpConnector = {
        ...editing,
        headers: syncAuthHeaderFromToken(editing.authToken, editing.headers),
      }
      const next = upsertMcpConnector(draft)
      setList(next)
      setEditing(draft)
      setIsNew(false)
      setMessage({ ok: true, text: '已保存连接器。' })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) })
    }
  }

  function onDelete(id: string) {
    if (!confirm('确定删除该连接器？')) return
    setList(deleteMcpConnector(id))
    if (editing?.id === id) closeEditor()
  }

  function toggleTool(name: string, enabled: boolean) {
    if (!editing) return
    setEditing({
      ...editing,
      tools: editing.tools.map((t) => (t.name === name ? { ...t, enabled } : t)),
    })
  }

  return (
    <div>
      <h2>连接器管理</h2>
      <p className="muted">
        登记远程 MCP（Streamable HTTP + Bearer）。勾选「按登录用户绑定」后，全员共用 URL 与
        Bearer，每人用 ERP 身份完成 OAuth。个人访问凭证留在中台，不要写入连接器。凭证只存本机。
      </p>

      {!editing ? (
        <>
          <div className="info-banner">
            <strong>说明：</strong>
            在此接入企业自建连接器 — 填写 MCP 服务信息、测试连接并保存；启用后即可在对话中调用。
          </div>

          <div className="panel-toolbar">
            <span className="muted">共 {list.length} 个服务</span>
            <div className="spacer" />
            <button
              type="button"
              className="btn"
              onClick={() => openCreate(createKingworkMcpTemplate())}
            >
              kingwork-mcp 模板
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => openCreate(createLarkConnectorTemplate())}
            >
              Lark 模板
            </button>
            <button type="button" className="btn primary" onClick={() => openCreate()}>
              + 添加自定义连接器
            </button>
          </div>

          {list.length === 0 ? (
            <div className="result" style={{ marginTop: 14 }}>
              暂无连接器。可先添加 kingwork-mcp 样板，或添加 Lark 模板后填入你的 lark-mcp URL。
            </div>
          ) : (
            <div className="connector-list">
              {list.map((c) => (
                <div key={c.id} className="connector-card">
                  <div className="connector-card-top">
                    <div
                      className="connector-avatar"
                      style={{ background: avatarColor(c.code || c.name) }}
                      aria-hidden="true"
                    >
                      {avatarLetter(c.name)}
                    </div>
                    <div className="connector-title-block">
                      <div className="connector-title-row">
                        <strong>{c.name}</strong>
                        {c.enabled ? (
                          <span className="tag status">已启用</span>
                        ) : (
                          <span className="tag">未启用</span>
                        )}
                      </div>
                      <div className="connector-meta" style={{ marginTop: 6 }}>
                        <span className="tag accent">{c.category || '未分类'}</span>
                        <span className="tag">{c.code}</span>
                        {c.testedAt ? (
                          <span className="tag ok">已测通 · {c.tools.length} 工具</span>
                        ) : (
                          <span className="tag">未测通</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <p className="muted connector-desc">{c.description || c.url}</p>
                  {c.userBinding ? <UserBindControls connector={c} variant="compact" /> : null}
                  <div className="connector-actions">
                    <button type="button" className="btn" onClick={() => openEdit(c)}>
                      编辑
                    </button>
                    <button type="button" className="btn danger" onClick={() => onDelete(c.id)}>
                      删除
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="form-card" style={{ marginTop: 12 }}>
          <div className="card-title-row">
            <h3 className="card-title" style={{ margin: 0 }}>
              {isNew ? '添加自定义连接器' : '编辑连接器'}
            </h3>
            <button type="button" className="btn" onClick={closeEditor}>
              返回列表
            </button>
          </div>
          <p className="muted">填写 MCP 服务信息，测试连接通过后即可保存并启用。</p>

          <div className="form-grid">
            <p className="field-section">基础信息</p>
            <label className="field">
              <span>名称 *</span>
              <input
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder="例：Lark"
              />
            </label>
            <label className="field">
              <span>编码 * {codeLocked ? '（创建后不可改）' : ''}</span>
              <input
                value={editing.code}
                disabled={codeLocked}
                onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                placeholder="例：lark"
              />
            </label>
            <label className="field">
              <span>分类</span>
              <input
                value={editing.category}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                placeholder="消息通信"
              />
            </label>
            <label className="field">
              <span>描述</span>
              <textarea
                rows={2}
                value={editing.description}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                placeholder="请输入描述"
              />
            </label>
            <label className="field">
              <span>官网 / 文档地址（选填）</span>
              <input
                value={editing.docsUrl}
                onChange={(e) => setEditing({ ...editing, docsUrl: e.target.value })}
                placeholder="https://open.larksuite.com"
              />
            </label>

            <p className="field-section">服务配置</p>
            <label className="field">
              <span>服务器类型 *</span>
              <input value="Streamable HTTP" disabled />
            </label>
            <label className="field">
              <span>服务器地址 *（MCP Server URL）</span>
              <input
                value={editing.url}
                onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                placeholder="https://mcp.example.com/mcp"
              />
            </label>
            <label className="field">
              <span>鉴权方式 *</span>
              <input value="Bearer Token" disabled />
            </label>
            <label className="field">
              <span>Bearer Token</span>
              <input
                type="password"
                value={editing.authToken}
                onChange={(e) => {
                  const authToken = e.target.value
                  setEditing({
                    ...editing,
                    authToken,
                    headers: syncAuthHeaderFromToken(authToken, editing.headers),
                  })
                }}
                placeholder="MCP_AUTH_TOKEN"
                autoComplete="off"
              />
            </label>
            <label className="field">
              <span>超时时间（秒）</span>
              <input
                type="number"
                min={1}
                max={600}
                value={editing.timeoutSec}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    timeoutSec: Number(e.target.value) || 60,
                  })
                }
              />
            </label>

            <label className="field checkbox-row">
              <input
                type="checkbox"
                checked={editing.userBinding}
                onChange={(e) => setEditing({ ...editing, userBinding: e.target.checked })}
              />
              <span>按登录用户绑定（OAuth）</span>
            </label>
            {editing.userBinding ? (
              <p className="muted" style={{ marginTop: 0 }}>
                调用自动带 X-Kingwork-User-Id。中台需提供 /oauth/status、/oauth/start、/oauth/unbind。
                未绑定返回 HTTP 403，error 为 user_not_bound（也接受 lark_not_bound 这类 *_not_bound）。
                钉钉、企微等按同一协议部署后，勾选此项即可，不必再改 Kingwork。
              </p>
            ) : null}
            {editing.userBinding ? <UserBindControls connector={editing} variant="full" /> : null}

            <div className="field">
              <span>Headers</span>
              <p className="muted" style={{ margin: '4px 0 8px' }}>
                Key 填 Authorization，Value 填 Bearer &lt;Token&gt;（与上方 Token 同步）。
                {editing.userBinding
                  ? ' X-Kingwork-User-Id 由系统按当前登录用户自动注入，勿手写。'
                  : ''}
              </p>
              {editing.headers.map((h, i) => (
                <div key={i} className="header-row">
                  <input
                    value={h.key}
                    placeholder="Key"
                    onChange={(e) => updateHeader(i, { key: e.target.value })}
                  />
                  <input
                    value={h.value}
                    placeholder="Value"
                    onChange={(e) => updateHeader(i, { value: e.target.value })}
                  />
                  <button type="button" className="btn" onClick={() => removeHeader(i)}>
                    删除
                  </button>
                </div>
              ))}
              <button type="button" className="btn" onClick={addHeader}>
                添加 Header
              </button>
            </div>

            <label className="field checkbox-row">
              <input
                type="checkbox"
                checked={editing.enabled}
                onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })}
              />
              <span>启用（进入对话工具列表；需先测通）</span>
            </label>
            <label className="field checkbox-row">
              <input
                type="checkbox"
                checked={editing.allowWrites}
                onChange={(e) => setEditing({ ...editing, allowWrites: e.target.checked })}
              />
              <span>允许写入类工具（发消息/建表等；默认关闭）</span>
            </label>
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => void onTestAndSave(false)}
            >
              {busy ? '测试中…' : '测试连接并保存'}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={onSaveOnly}>
              仅保存
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void onTestAndSave(true)}
            >
              测通并启用
            </button>
          </div>

          {message ? (
            <div className={message.ok ? 'result ok' : 'result bad'}>{message.text}</div>
          ) : null}

          {editing.tools.length > 0 ? (
            <div className="tool-whitelist">
              <p className="field-section">工具白名单（{editing.tools.length}）</p>
              <p className="muted">取消勾选可禁用单个工具；标记「写」的工具还需打开「允许写入类工具」。</p>
              <ul className="tool-check-list">
                {editing.tools.map((t) => (
                  <li key={t.name}>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={t.enabled}
                        onChange={(e) => toggleTool(t.name, e.target.checked)}
                      />
                      <span>
                        <code>{t.name}</code>
                        {t.likelyWrite ? <span className="tag">写</span> : null}
                        {t.description ? (
                          <span className="muted"> — {t.description.slice(0, 80)}</span>
                        ) : null}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="form-actions">
                <button type="button" className="btn" onClick={onSaveOnly}>
                  保存白名单
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {!editing ? (
        <p className="muted foot-note">
          列表共 {list.length} 个；刷新页面后仍保留（localStorage）。
          <button type="button" className="text-btn" style={{ marginLeft: 8 }} onClick={refresh}>
            重新加载
          </button>
        </p>
      ) : null}
    </div>
  )
}
