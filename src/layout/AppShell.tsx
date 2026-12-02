import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { UserLoginMenu } from '../components/UserLoginMenu'
import {
  HISTORY_SAMPLES,
  IA_MODE_DEFAULT,
  IA_NAV,
  modeForViewId,
  pathForView,
  type IaMode,
} from '../lib/iaNav'

const MODES: { id: IaMode; label: string; glyph: string }[] = [
  { id: 'work', label: '工作', glyph: '▦' },
  { id: 'manage', label: '管理', glyph: '⌂' },
  { id: 'dev', label: '开发', glyph: '</>' },
]

function resolveMode(pathname: string): IaMode {
  const parts = pathname.split('/').filter(Boolean)
  if (parts[0] === 'manage' || parts[0] === 'dev' || parts[0] === 'work') {
    return parts[0]
  }
  if (parts[0] === 'settings' || parts[0] === 'points' || parts[0] === 'artifact') {
    return 'work'
  }
  const viewId = parts[1]
  return (viewId && modeForViewId(viewId)) || 'work'
}

export function AppShell() {
  const location = useLocation()
  const navigate = useNavigate()
  const isEnterprise = location.pathname.startsWith('/enterprise')

  if (isEnterprise) {
    return <Outlet />
  }

  const mode = resolveMode(location.pathname)
  const activeView =
    location.pathname.split('/').filter(Boolean)[1] || IA_MODE_DEFAULT[mode]

  return (
    <div className="app-frame">
      <div className="shell shell-light">
        <aside className="sidebar">
          <div className="brand-row">
            <div className="brand">Kingwork</div>
            <div className="top-tools">
              <button
                type="button"
                className="icon-btn"
                title="待办（占位）"
                onClick={() => navigate('/work/scheduled')}
              >
                ☐
              </button>
              <button
                type="button"
                className="icon-btn"
                title="通知（占位）"
                onClick={() => navigate('/work/discover')}
              >
                🔔
                <span className="icon-dot" />
              </button>
            </div>
          </div>

          <div className="mode-switch" role="tablist" aria-label="模式">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                className={mode === m.id ? 'mode-btn active' : 'mode-btn'}
                onClick={() => navigate(pathForView(IA_MODE_DEFAULT[m.id]))}
              >
                <span className="mode-glyph">{m.glyph}</span>
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          <nav className="nav" aria-label="主导航">
            {IA_NAV[mode].map((sec, idx) => (
              <div key={sec.section ?? idx} className="nav-section">
                {sec.section ? <div className="nav-label">{sec.section}</div> : null}
                {sec.items.map((it) => (
                  <NavLink
                    key={it.id}
                    to={pathForView(it.id)}
                    className={({ isActive }) =>
                      isActive || activeView === it.id ? 'nav-item active' : 'nav-item'
                    }
                  >
                    <span className="nav-glyph" aria-hidden>
                      {it.glyph}
                    </span>
                    <span className="nav-text">{it.label}</span>
                    {it.badge ? <span className="nav-badge">{it.badge}</span> : null}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>

          {mode === 'work' ? (
            <div className="history-pane">
              <div className="history-tabs">
                <button type="button" className="history-tab active">
                  历史对话
                </button>
                <button type="button" className="history-tab" disabled>
                  定时任务
                </button>
                <span className="history-search" title="搜索会话（占位）">
                  ⌕
                </span>
              </div>
              <button type="button" className="hist-folder" disabled>
                默认 ▾
              </button>
              {HISTORY_SAMPLES.map((title) => (
                <button
                  key={title}
                  type="button"
                  className="hist-item"
                  onClick={() => navigate('/work/new-task')}
                  title="占位 · 跳到新任务"
                >
                  {title}
                </button>
              ))}
            </div>
          ) : (
            <div className="history-pane quiet">
              <div className="hist-item muted">暂无对话</div>
            </div>
          )}

          <div className="sidebar-foot">
            <UserLoginMenu />
          </div>
        </aside>

        <main className="main">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
