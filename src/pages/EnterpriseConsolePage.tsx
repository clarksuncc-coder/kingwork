import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CONSOLE_NAV } from '../lib/iaNav'

export function EnterpriseConsolePage() {
  const [page, setPage] = useState('总览')
  const path = useMemo(() => {
    for (const group of CONSOLE_NAV) {
      const hit = group.items.find((it) => it.name === page)
      if (hit) return hit.path
    }
    return '/console'
  }, [page])

  return (
    <div className="console-app">
      <div className="console-top">
        <div className="console-brand">
          <Link to="/work/new-task" className="console-back">
            ← 返回客户端
          </Link>
          <span className="console-brand-name">Kingwork</span>
          <button type="button" className="btn ghost tiny" disabled>
            权益明细
          </button>
        </div>
        <div className="console-top-meta">
          <span className="muted console-path">{path}</span>
        </div>
      </div>
      <div className="console-shell">
        <nav className="console-nav" aria-label="企业配置">
          {CONSOLE_NAV.map((sec) => (
            <div key={sec.g ?? '_root'} className="console-nav-group">
              {sec.g ? <div className="console-nav-g">{sec.g}</div> : null}
              {sec.items.map((it) => (
                <button
                  key={it.path}
                  type="button"
                  className={page === it.name ? 'console-nav-item active' : 'console-nav-item'}
                  onClick={() => setPage(it.name)}
                >
                  <span>{it.name}</span>
                  {it.badge ? <span className="console-badge">{it.badge}</span> : null}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="console-body">
          <header className="page-head">
            <h1>{page}</h1>
            <p className="muted">
              企业 Console 占位页（对齐 IA 原型）。路径 <code>{path}</code> · 业务逻辑未接入。
            </p>
          </header>
          <div className="placeholder-card">
            <div className="placeholder-badge">占位</div>
            <p>成员、计量、连接器、智能体运营等管理能力将在此实现；当前仅展示信息架构。</p>
          </div>
        </div>
      </div>
    </div>
  )
}
