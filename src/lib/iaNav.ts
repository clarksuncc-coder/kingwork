/** 客户端 IA 导航结构（视觉对齐 Lingee 客户端，文案用 Kingwork 自有叫法） */

export type IaMode = 'work' | 'manage' | 'dev'

export type IaNavItem = {
  id: string
  label: string
  /** 简约线型图标字符 */
  glyph: string
  badge?: string
  implemented?: boolean
}

export type IaNavSection = {
  section?: string
  items: IaNavItem[]
}

export const IA_NAV: Record<IaMode, IaNavSection[]> = {
  work: [
    {
      items: [
        { id: 'wb-helpdesk', label: 'Helpdesk WorkBench', glyph: '◎' },
        { id: 'wb-land', label: 'Land BD', glyph: '◎' },
        { id: 'wb-ticket', label: '工单平台', glyph: '◎' },
        { id: 'wb-submitter', label: '工单提交人工作台', glyph: '↗' },
        { id: 'wb-test', label: '工单平台测试', glyph: '💬' },
        { id: 'new-task', label: '新任务', glyph: '✦', implemented: true },
        { id: 'scheduled', label: '定时任务', glyph: '⏱' },
        { id: 'agents', label: '智能体', glyph: '◈' },
        { id: 'skills', label: '技能', glyph: '@' },
        { id: 'discover', label: '发现', glyph: '✧' },
      ],
    },
  ],
  manage: [
    {
      items: [
        { id: 'assistant', label: '协作助手', glyph: '✧', badge: 'Beta' },
        { id: 'space', label: '空间', glyph: '⬡', badge: 'Beta' },
        { id: 'ai-org', label: 'AI 组织', glyph: '▦' },
        { id: 'cockpit', label: '态势', glyph: '◎' },
        { id: 'audit', label: '审批中心', glyph: '☰' },
      ],
    },
  ],
  dev: [
    {
      items: [
        { id: 'dev-session', label: '新会话', glyph: '💬' },
        { id: 'dev-skill', label: '技能开发', glyph: '⌁' },
        { id: 'dev-agent', label: '智能体开发', glyph: '◈' },
        { id: 'dev-app', label: '应用开发', glyph: '▦' },
        { id: 'dev-comp', label: '业务组件', glyph: '⛓' },
        { id: 'workspace', label: 'workspace', glyph: '📁' },
      ],
    },
  ],
}

export const IA_TITLES: Record<string, string> = {
  'new-task': '新任务',
  scheduled: '定时任务',
  agents: '智能体',
  skills: '技能',
  discover: '发现',
  'wb-helpdesk': 'Helpdesk WorkBench',
  'wb-land': 'Land BD',
  'wb-ticket': '工单平台',
  'wb-submitter': '工单提交人工作台',
  'wb-test': '工单平台测试',
  assistant: '协作助手',
  space: '空间',
  'ai-org': 'AI 组织',
  cockpit: '态势',
  audit: '审批中心',
  'dev-session': '开发会话',
  'dev-skill': '技能开发',
  'dev-agent': '智能体开发',
  'dev-app': '应用开发',
  'dev-comp': '业务组件',
  workspace: 'workspace',
  artifact: '知识库 / 成果',
  points: '点数用量',
  settings: '设置',
  enterprise: '企业配置',
}

export const IA_MODE_DEFAULT: Record<IaMode, string> = {
  work: 'new-task',
  manage: 'assistant',
  dev: 'dev-session',
}

export const HISTORY_SAMPLES = [
  'Last Quarter Sales by Region',
  'Generate CEO Dashboard',
  'Query Sales Order',
  '本周待办汇总',
]

export function modeForViewId(viewId: string): IaMode | null {
  for (const mode of Object.keys(IA_NAV) as IaMode[]) {
    if (IA_NAV[mode].some((sec) => sec.items.some((it) => it.id === viewId))) return mode
  }
  return null
}

export function pathForView(viewId: string): string {
  if (viewId === 'new-task') return '/work/new-task'
  const mode = modeForViewId(viewId)
  if (!mode) return `/work/${viewId}`
  return `/${mode}/${viewId}`
}

export type SettingsSection = {
  id: string
  label: string
  implemented?: boolean
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'account', label: '账户管理' },
  { id: 'plan', label: '套餐与点数' },
  { id: 'general', label: '通用' },
  { id: 'browser', label: '浏览器' },
  { id: 'shortcuts', label: '快捷键' },
  { id: 'devcfg', label: '开发配置', implemented: true },
  { id: 'memory', label: '个人记忆' },
  { id: 'archive', label: '归档管理' },
  { id: 'help', label: '帮助与反馈' },
  { id: 'about', label: '关于' },
]

export type ConsoleNavItem = { name: string; path: string; badge?: number }
export type ConsoleNavGroup = { g: string | null; items: ConsoleNavItem[] }

export const CONSOLE_NAV: ConsoleNavGroup[] = [
  { g: null, items: [{ name: '总览', path: '/console/ops-dashboard' }] },
  {
    g: '通用配置',
    items: [
      { name: '成员管理', path: '/console/member' },
      { name: '计量看板', path: '/console/metering' },
      { name: '角色配置', path: '/console/roles' },
      { name: '应用菜单管理', path: '/console/app-menu' },
      { name: '热词管理', path: '/console/hotwords' },
      { name: '公共参数', path: '/console/public-params' },
      { name: '水印配置', path: '/console/watermark' },
    ],
  },
  {
    g: '运营分析',
    items: [
      { name: '智能体运营看板', path: '/console/agent-ops' },
      { name: '数据云', path: '/console/data-cloud' },
    ],
  },
  {
    g: '资源管理',
    items: [
      { name: '智能体', path: '/console/agents' },
      { name: '技能', path: '/console/skills' },
      { name: '定时任务模板', path: '/console/schedule-templates' },
      { name: '发现', path: '/console/discover' },
      { name: '知识管理', path: '/console/knowledge' },
      { name: '会议管理', path: '/console/meetings' },
      { name: '待审核', path: '/console/pending-review', badge: 28 },
    ],
  },
  {
    g: '智能体管理',
    items: [
      { name: '费用审核智能体', path: '/console/agent-admin/expense' },
      { name: 'CFO 助理智能体', path: '/console/agent-admin/cfo' },
      { name: '审批助手智能体', path: '/console/agent-admin/approval' },
    ],
  },
  {
    g: '集成与配置',
    items: [
      { name: '集成连接器', path: '/console/connector' },
      { name: '连接器管理', path: '/console/connector-manage' },
      { name: '白名单申请', path: '/console/whitelist' },
      { name: '单点登录集成', path: '/console/sso' },
      { name: '外部身份源', path: '/console/idp' },
    ],
  },
  {
    g: '开放平台',
    items: [
      { name: '第三方应用', path: '/console/third-party' },
      { name: 'OpenAPI', path: '/console/openapi' },
      { name: 'A2A', path: '/console/a2a' },
    ],
  },
  {
    g: '开发配置',
    items: [
      { name: 'ERP 测试环境', path: '/console/erp-env' },
      { name: '参数配置', path: '/console/tenant-param' },
    ],
  },
  {
    g: '安全与审计',
    items: [
      { name: '安全中心', path: '/console/security' },
      { name: '成员登录日志', path: '/console/logs/login' },
      { name: '配置中心日志', path: '/console/logs/config' },
      { name: '会话日志', path: '/console/logs/session' },
      { name: '审核记录列表', path: '/console/logs/review' },
      { name: '隐私协议配置', path: '/console/privacy' },
    ],
  },
  {
    g: '运行日志',
    items: [
      { name: '模型调用日志', path: '/console/logs/model' },
      { name: 'API 调用日志', path: '/console/logs/api' },
    ],
  },
  {
    g: '用户行为',
    items: [
      { name: '用户交互日志', path: '/console/logs/interaction' },
      { name: '产物操作日志', path: '/console/logs/artifact' },
      { name: '用户行为反馈', path: '/console/logs/feedback' },
    ],
  },
]

/** 发现页占位内容（避免竞品专用叫法） */
export const DISCOVER_SCENARIOS = [
  {
    title: '经营分析与管理闭环',
    tone: 'green',
    audience: 'CEO / CFO / 业务单元负责人',
    gains: '归因报告、管理看板、行动建议',
  },
  {
    title: '业务系统智能办理',
    tone: 'orange',
    audience: '一线业务操作人员',
    gains: '直连业务系统、一句话办理',
  },
  {
    title: '智能汇报与演示文稿',
    tone: 'blue',
    audience: '管理者 / 销售 / 财务 / HR',
    gains: 'PPT、HTML、经营 / 季度 / 月度汇报',
  },
  {
    title: '企业 AI 原生开发赋能',
    tone: 'rose',
    audience: '开发者 / 实施顾问 / 产品设计',
    gains: '技能开发、智能体开发、组件实践',
  },
]

export const DISCOVER_PRACTICES = [
  { title: '客户信用与坏账风险分析', desc: '实时评估客户信用风险，为信用政策提供数据支撑', meta: '示例套件' },
  { title: '智能汇报 · 在线编辑演示', desc: '文字修改、组件插入、页面重排与图表联动', meta: '示例套件' },
  { title: '智能制造 · 数智化转型汇报', desc: '价值链、经营指标、产能效率与转型路线', meta: '示例套件' },
  { title: '出差申请及预定', desc: '主动收集差标，直连商旅流程（占位）', meta: '示例套件' },
  { title: '差旅报销', desc: '差旅全流程闭环，自动校验合规性（占位）', meta: '示例套件' },
  { title: '应收账龄与到期分析', desc: '应收总额、账龄结构、逾期风险综合分析', meta: '示例套件' },
  { title: '企业上下文驱动汇报', desc: '经营数据与知识库组织成可核验汇报', meta: '示例套件' },
  { title: '领用申请', desc: '一句话完成领用申请，无需硬背流程', meta: '示例套件' },
  { title: '采购需求提报', desc: '一句话或上传清单，需求直达采购', meta: '示例套件' },
  { title: '费用报销', desc: '日常费用报销流程占位', meta: '示例套件' },
]
