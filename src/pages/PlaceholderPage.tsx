import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  DISCOVER_PRACTICES,
  DISCOVER_SCENARIOS,
  IA_TITLES,
} from '../lib/iaNav'

type Props = {
  title?: string
  description?: string
}

export function PlaceholderPage({ title, description }: Props) {
  const { viewId, page } = useParams()
  const key = viewId || page || ''
  const heading = title || IA_TITLES[key] || key || '功能占位'

  if (key === 'discover') return <DiscoverPlaceholder />
  if (key === 'audit') return <AuditPlaceholder />
  if (key === 'agents' || key === 'skills') return <CatalogPlaceholder kind={key} />
  if (key.startsWith('wb-')) return <WorkbenchPlaceholder title={heading} />
  if (key === 'assistant' || key === 'space' || key === 'ai-org' || key === 'cockpit') {
    return <ManagePlaceholder title={heading} viewId={key} />
  }
  if (key.startsWith('dev-') || key === 'workspace') {
    return <DevPlaceholder title={heading} />
  }
  if (key === 'scheduled') return <ScheduledPlaceholder />

  return (
    <div className="page placeholder-page">
      <header className="page-head">
        <h1>{heading}</h1>
        <p className="muted">
          {description || '占位页面 · 可滚动浏览结构，业务逻辑尚未接入。'}
        </p>
      </header>
      <div className="placeholder-card">
        <div className="placeholder-badge">占位</div>
        <p>后续在此实现真实功能。可先继续使用：</p>
        <ul>
          <li>
            <Link to="/work/new-task">新任务</Link>（聊天）
          </li>
          <li>
            <Link to="/settings">设置 → 开发配置</Link>
          </li>
        </ul>
      </div>
    </div>
  )
}

function DiscoverPlaceholder() {
  const [tab, setTab] = useState<'public' | 'enterprise'>('public')
  const [area, setArea] = useState<'plaza' | 'lab'>('plaza')

  return (
    <div className="page discover-page">
      <div className="discover-top">
        <div className="seg-tabs">
          <button
            type="button"
            className={area === 'plaza' ? 'seg-tab active' : 'seg-tab'}
            onClick={() => setArea('plaza')}
          >
            广场
          </button>
          <button
            type="button"
            className={area === 'lab' ? 'seg-tab active' : 'seg-tab'}
            onClick={() => setArea('lab')}
          >
            实验室
          </button>
        </div>
      </div>

      {area === 'lab' ? (
        <div className="placeholder-card" style={{ marginTop: 24 }}>
          <div className="placeholder-badge">占位</div>
          <h2 style={{ marginTop: 0 }}>实验室</h2>
          <p className="muted">实验性能力与预览通道占位，可继续滚动查看其它入口。</p>
        </div>
      ) : (
        <>
          <div className="seg-tabs" style={{ marginTop: 8 }}>
            <button
              type="button"
              className={tab === 'public' ? 'seg-tab active' : 'seg-tab'}
              onClick={() => setTab('public')}
            >
              公开广场
            </button>
            <button
              type="button"
              className={tab === 'enterprise' ? 'seg-tab active' : 'seg-tab'}
              onClick={() => setTab('enterprise')}
            >
              企业专区
            </button>
          </div>

          <header className="discover-hero">
            <h1>探索更多工作可能</h1>
            <p className="muted">
              从个人工作、管理决策到 AI 开发，发现可复用实践（占位内容，可滚动浏览）。
            </p>
          </header>

          <section className="discover-section">
            <h2>精选场景</h2>
            <div className="scenario-grid">
              {DISCOVER_SCENARIOS.map((s) => (
                <button key={s.title} type="button" className={`scenario-card tone-${s.tone}`}>
                  <strong>{s.title}</strong>
                  <div className="scenario-meta">
                    <span>适合人群</span> {s.audience}
                  </div>
                  <div className="scenario-meta">
                    <span>可获得</span> {s.gains}
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="discover-section">
            <div className="section-head">
              <div>
                <h2>实践库</h2>
                <p className="muted">逛真实案例结构，找灵感做同款（占位）</p>
              </div>
              <div className="section-tools">
                <button type="button" className="btn" disabled>
                  我的收藏
                </button>
                <input className="search-input" placeholder="搜索标题" disabled />
              </div>
            </div>
            {tab === 'enterprise' ? (
              <div className="placeholder-card">
                <div className="placeholder-badge">占位</div>
                <p className="muted">企业专区实践将按租户可见范围展示。</p>
              </div>
            ) : (
              <div className="practice-grid">
                {DISCOVER_PRACTICES.map((p) => (
                  <button key={p.title} type="button" className="practice-card">
                    <div className="practice-cover" />
                    <div className="practice-body">
                      <strong>{p.title}</strong>
                      <p>{p.desc}</p>
                      <div className="practice-foot">
                        <span>{p.meta}</span>
                        <span className="muted">0 · 0</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function AuditPlaceholder() {
  const [range, setRange] = useState<'今日' | '本周' | '本月'>('本周')
  return (
    <div className="page audit-page">
      <header className="page-head">
        <h1>审批中心</h1>
        <p className="muted">管理侧审批协同占位 · 可切换时间范围浏览空态结构。</p>
      </header>

      <div className="audit-summary">
        <div className="audit-summary-top">
          <strong>AI 审批纪要</strong>
          <div className="seg-tabs compact">
            {(['今日', '本周', '本月'] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={range === r ? 'seg-tab active' : 'seg-tab'}
                onClick={() => setRange(r)}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className="stat-row">
          <div className="stat">
            <div className="k">AI 审批任务数</div>
            <div className="v">0 项</div>
            <div className="muted">总任务数 0</div>
          </div>
          <div className="stat">
            <div className="k">重点关注</div>
            <div className="v">0 项</div>
          </div>
        </div>
        <div className="audit-empty-banner">{range}暂无审批任务</div>
      </div>

      <div className="page-toolbar">
        <div className="seg-tabs compact">
          <button type="button" className="seg-tab active">
            待审批 0
          </button>
          <button type="button" className="seg-tab">
            已审批 0
          </button>
        </div>
        <input className="search-input" placeholder="搜索单号、标题、提报人" disabled />
        <button type="button" className="btn" disabled>
          批量操作
        </button>
      </div>

      <div className="empty-state">
        <div className="empty-icon">🗂</div>
        <div>暂无相关审批</div>
        <p className="muted">对接审批流后将在此列出任务。</p>
      </div>
    </div>
  )
}

function CatalogPlaceholder({ kind }: { kind: 'agents' | 'skills' }) {
  const title = kind === 'agents' ? '智能体' : '技能'
  const items = useMemo(
    () =>
      kind === 'agents'
        ? ['财务报表智能体', '超级分析智能体', '费用审核智能体', '审批助手']
        : ['生成 PPT', 'ERP 查询', '商旅预订', '文档摘要'],
    [kind],
  )
  return (
    <div className="page">
      <header className="page-head">
        <h1>{title}</h1>
        <p className="muted">目录占位 · 点击卡片无业务副作用。</p>
      </header>
      <div className="page-toolbar">
        <input className="search-input" placeholder={`搜索${title}`} disabled />
        <button type="button" className="btn primary" disabled>
          + 导入
        </button>
      </div>
      <div className="catalog-grid">
        {items.map((name) => (
          <button key={name} type="button" className="catalog-card">
            <strong>{name}</strong>
            <span className="placeholder-badge">占位</span>
            <p className="muted">启用状态与调用次数待接入。</p>
          </button>
        ))}
      </div>
    </div>
  )
}

function WorkbenchPlaceholder({ title }: { title: string }) {
  return (
    <div className="page">
      <header className="page-head">
        <h1>{title}</h1>
        <p className="muted">SSO 嵌入工作台占位 · 未来以 iframe + OAuth 打开业务应用。</p>
      </header>
      <div className="workbench-frame">
        <div className="placeholder-badge">占位 · SSO 工作台</div>
        <p>此处将嵌入独立业务系统（工单 / Helpdesk / BD 等）。</p>
        <p className="muted">当前仅保留信息架构与滚动浏览结构。</p>
        <div className="fake-rows">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="fake-row" />
          ))}
        </div>
      </div>
    </div>
  )
}

function ManagePlaceholder({ title, viewId }: { title: string; viewId: string }) {
  const hints: Record<string, string> = {
    assistant: '团队协作助手入口（替代竞品专用昵称）。会话与待办协同将在此展开。',
    space: '空间成员、知识与会议纪要的聚合视图占位。',
    'ai-org': '按组织节点绑定主题数据与智能体（占位）。',
    cockpit: '态势看板与指标卡片占位，可滚动预览布局。',
  }
  return (
    <div className="page">
      <header className="page-head">
        <h1>{title}</h1>
        <p className="muted">{hints[viewId] || '管理能力占位。'}</p>
      </header>
      <div className="stat-row">
        <div className="stat">
          <div className="k">会话</div>
          <div className="v">0</div>
        </div>
        <div className="stat">
          <div className="k">成员</div>
          <div className="v">—</div>
        </div>
        <div className="stat">
          <div className="k">待办</div>
          <div className="v">0</div>
        </div>
      </div>
      <div className="placeholder-card">
        <div className="placeholder-badge">占位</div>
        <p className="muted">暂无对话与内容。结构已按客户端 IA 铺开，便于后续接入。</p>
      </div>
      <div className="fake-rows" style={{ marginTop: 16 }}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="fake-row" />
        ))}
      </div>
    </div>
  )
}

function DevPlaceholder({ title }: { title: string }) {
  return (
    <div className="page">
      <header className="page-head">
        <h1>{title}</h1>
        <p className="muted">开发模式占位 · 技能 / 智能体 / 应用脚手架将放在此。</p>
      </header>
      <div className="catalog-grid">
        {['从模板创建', '导入仓库', '连接工作树', '发布到企业库'].map((n) => (
          <button key={n} type="button" className="catalog-card">
            <strong>{n}</strong>
            <span className="placeholder-badge">占位</span>
            <p className="muted">点击无业务逻辑。</p>
          </button>
        ))}
      </div>
    </div>
  )
}

function ScheduledPlaceholder() {
  return (
    <div className="page">
      <header className="page-head">
        <h1>定时任务</h1>
        <p className="muted">个人定时任务列表占位。</p>
      </header>
      <div className="page-toolbar">
        <button type="button" className="btn primary" disabled>
          + 新建任务
        </button>
      </div>
      <div className="placeholder-card">
        <div className="placeholder-badge">占位</div>
        <p>例如：My to-dos for today · 每天 08:00</p>
      </div>
    </div>
  )
}
