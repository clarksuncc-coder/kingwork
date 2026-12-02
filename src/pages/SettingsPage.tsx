import { useMemo, useState } from 'react'
import { SETTINGS_SECTIONS } from '../lib/iaNav'
import { DataConnectionPanel } from './DataConnectionPanel'
import { McpSettingsPanel } from './McpSettingsPanel'
import { ModelSettingsPanel } from './ModelSettingsPanel'

type DevTab = 'models' | 'dataconn' | 'mcp'

export function SettingsPage() {
  const [active, setActive] = useState(SETTINGS_SECTIONS[5]?.id ?? 'devcfg')
  const [devTab, setDevTab] = useState<DevTab>('mcp')

  const section = useMemo(
    () => SETTINGS_SECTIONS.find((s) => s.id === active) ?? SETTINGS_SECTIONS[0],
    [active],
  )

  return (
    <div className="page settings-page">
      <header className="page-head">
        <h1>设置</h1>
        <p className="muted">
          对齐客户端 IA：侧栏结构来自原型；「开发配置」下为已实现的模型 / 数据连接 / 连接器，其余为占位。
        </p>
      </header>

      <div className="settings-layout">
        <aside className="settings-nav">
          {SETTINGS_SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={active === s.id ? 'settings-nav-item active' : 'settings-nav-item'}
              onClick={() => setActive(s.id)}
            >
              <span>{s.label}</span>
              <span className="tag">{s.implemented ? '已做' : '占位'}</span>
            </button>
          ))}
        </aside>

        <section className="settings-body">
          {section.id === 'devcfg' ? (
            <div className="devcfg-panel">
              <h2>开发配置</h2>
              <p className="muted">模型 API、ERP 融合地址、MCP / Lark 连接器（原有能力，未改业务逻辑）。</p>
              <div className="seg-tabs">
                {(
                  [
                    { id: 'models', label: '模型与 API' },
                    { id: 'dataconn', label: '数据连接' },
                    { id: 'mcp', label: '连接器 / MCP' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={devTab === t.id ? 'seg-tab active' : 'seg-tab'}
                    onClick={() => setDevTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="devcfg-body">
                {devTab === 'models' ? (
                  <ModelSettingsPanel />
                ) : devTab === 'dataconn' ? (
                  <DataConnectionPanel />
                ) : (
                  <McpSettingsPanel />
                )}
              </div>
            </div>
          ) : (
            <PlaceholderSettings sectionId={section.id} label={section.label} />
          )}
        </section>
      </div>
    </div>
  )
}

function PlaceholderSettings({ sectionId, label }: { sectionId: string; label: string }) {
  const hints: Record<string, string> = {
    account: '本地/个人账号与资料（占位）。ERP 登录仍在左下角用户菜单。',
    plan: '套餐、席位与点数（占位）。',
    general: '语言、启动项等通用偏好（占位）。',
    browser: '内置浏览 / Computer Use 运行时（占位）。',
    shortcuts: '快捷键方案（占位）。',
    memory: '个人记忆开关与条目（占位）。',
    archive: '归档会话与清理（占位）。',
    help: '帮助文档与反馈入口（占位）。',
    about: 'Kingwork · 个人 AI 工作智能体。',
  }
  return (
    <div>
      <h2>{label}</h2>
      <div className="placeholder-card">
        <div className="placeholder-badge">占位</div>
        <p className="muted">{hints[sectionId] || '功能占位，业务未接入。'}</p>
      </div>
    </div>
  )
}
