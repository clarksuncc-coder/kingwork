import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { isModelConfigured, runChatWithTools } from '../lib/chatCompletion'
import { isErpLoggedIn, loadErpSession, type ErpSession } from '../lib/erpConnection'
import { onErpSessionChanged } from '../lib/erpSessionEvents'
import {
  connectorAuthToken,
  connectorLabel,
  findUserBindingConnector,
  getMidtierBase,
  openUserBindPopup,
  requireErpUserId,
  waitForUserBind,
} from '../lib/userBinding'
import {
  onUserBindRequired,
  type UserBindRequiredDetail,
} from '../lib/userBindEvents'
import { isMcpReady, listChatReadyConnectors } from '../lib/mcpConnection'
import { loadModelConfig } from '../lib/modelConfig'

type UiMessage = {
  id: string
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
}

const EXAMPLES = [
  '我有哪些客户？',
  '列出我的待审核订单',
  'ping 一下远程 MCP',
]

const CHAT_KEY_PREFIX = 'kingwork.chatByUser.'

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/** 按 ERP 身份隔离任务线程；未登录用 guest */
function chatOwnerKey(session: ErpSession | null): string {
  if (!session?.identity?.id) return 'guest'
  return `user:${session.identity.id}:${session.identity.username}`
}

function storageKey(owner: string): string {
  return `${CHAT_KEY_PREFIX}${owner}`
}

function loadMessagesFor(owner: string): UiMessage[] {
  try {
    const raw = sessionStorage.getItem(storageKey(owner))
    if (!raw) return []
    const parsed = JSON.parse(raw) as UiMessage[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveMessagesFor(owner: string, messages: UiMessage[]): void {
  try {
    if (messages.length === 0) {
      sessionStorage.removeItem(storageKey(owner))
      return
    }
    sessionStorage.setItem(storageKey(owner), JSON.stringify(messages))
  } catch {
    /* quota / private mode */
  }
}

export function ChatPage() {
  const [erpSession, setErpSession] = useState<ErpSession | null>(() => loadErpSession())
  const ownerRef = useRef(chatOwnerKey(loadErpSession()))
  const [messages, setMessages] = useState<UiMessage[]>(() =>
    loadMessagesFor(chatOwnerKey(loadErpSession())),
  )
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bindPrompt, setBindPrompt] = useState<UserBindRequiredDetail | null>(null)
  const [bindBusy, setBindBusy] = useState(false)
  /** 换人后丢弃进行中请求的回调 */
  const epochRef = useRef(0)

  useEffect(() => {
    return onUserBindRequired((detail) => setBindPrompt(detail))
  }, [])

  useEffect(() => {
    return onErpSessionChanged(() => {
      const nextSession = loadErpSession()
      const nextOwner = chatOwnerKey(nextSession)
      const prevOwner = ownerRef.current

      if (nextOwner === prevOwner) {
        setErpSession(nextSession)
        return
      }

      // 持久化旧身份线程，再载入新身份线程
      setMessages((prev) => {
        saveMessagesFor(prevOwner, prev)
        return loadMessagesFor(nextOwner)
      })
      ownerRef.current = nextOwner
      epochRef.current += 1
      setErpSession(nextSession)
      setInput('')
      setError(null)
      setBindPrompt(null)
      setSending(false)
    })
  }, [])

  async function onBindFromChat() {
    if (!bindPrompt) return
    setBindBusy(true)
    try {
      const connector = findUserBindingConnector(bindPrompt)
      const token = connector ? connectorAuthToken(connector) : ''
      const label = connector ? connectorLabel(connector) : bindPrompt.connectorName || '该连接器'
      if (!connector || !token) {
        setError(`未找到「${label}」连接器或 Bearer。请到设置 → 连接器管理填写 MCP Bearer，并勾选按登录用户绑定。`)
        return
      }
      const userId = requireErpUserId()
      const base = getMidtierBase(connector)
      const popup = await openUserBindPopup(base, token, userId, `kingwork-oauth-${connector.code}`)
      const status = await waitForUserBind(base, token, userId, { popup })
      if (status.bound && !status.expired) {
        setBindPrompt(null)
        setError(null)
      } else {
        setError(`${label}仍未绑定，请完成授权后重试`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBindBusy(false)
    }
  }

  useEffect(() => {
    saveMessagesFor(ownerRef.current, messages)
  }, [messages])

  const liveConfig = loadModelConfig()
  const liveConfigured = isModelConfigured(liveConfig)
  const erpReady = isErpLoggedIn(erpSession)
  const mcpReady = isMcpReady()
  const mcpCount = listChatReadyConnectors().length

  async function sendText(text: string) {
    const trimmed = text.trim()
    if (!trimmed || sending) return

    const latest = loadModelConfig()
    if (!isModelConfigured(latest)) {
      setError('请先在「设置 → 模型与 API」中配置并测试连接')
      return
    }

    const epoch = epochRef.current
    const ownerAtSend = ownerRef.current

    setError(null)
    setInput('')

    const userMsg: UiMessage = { id: uid(), role: 'user', content: trimmed }
    const nextMessages = [...messages, userMsg]
    setMessages(nextMessages)
    setSending(true)

    const history = nextMessages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }))

    const result = await runChatWithTools(latest, history, {
      onTrace: (trace) => {
        if (epochRef.current !== epoch || ownerRef.current !== ownerAtSend) return
        setMessages((prev) => [
          ...prev,
          {
            id: uid(),
            role: 'tool',
            content: `${trace.ok ? '✓' : '✗'} ${trace.name}${
              trace.args && trace.args !== '{}' ? ` ${trace.args}` : ''
            }\n${trace.resultPreview}`,
          },
        ])
      },
    })

    if (epochRef.current !== epoch || ownerRef.current !== ownerAtSend) {
      return
    }

    setSending(false)

    if (!result.ok) {
      setError(result.message)
      setMessages((prev) => [
        ...prev,
        { id: uid(), role: 'system', content: `错误：${result.message}` },
      ])
      return
    }

    setMessages((prev) => [...prev, { id: uid(), role: 'assistant', content: result.content }])
  }

  async function onSend() {
    await sendText(input)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void onSend()
    }
  }

  function onClearThread() {
    epochRef.current += 1
    setMessages([])
    setInput('')
    setError(null)
    setSending(false)
    saveMessagesFor(ownerRef.current, [])
  }

  const empty = messages.length === 0

  return (
    <div className="page chat-page">
      <header className="page-head">
        <h1>新任务</h1>
        <p className="muted">
          {liveConfigured ? (
            <>
              模型：<code>{liveConfig.model}</code>
              {' · '}
              {erpReady && erpSession ? (
                <>
                  ERP：{erpSession.identity.name}（
                  {erpSession.dataScope.org_name || erpSession.dataScope.scope_type}）
                </>
              ) : (
                <>ERP：未登录</>
              )}
              {' · '}
              {mcpReady ? <>连接器：{mcpCount} 个已启用</> : <>连接器：未启用</>}
              {!empty ? (
                <>
                  {' · '}
                  <button type="button" className="text-btn" onClick={onClearThread}>
                    清空本线程
                  </button>
                </>
              ) : null}
            </>
          ) : (
            <>
              尚未配置模型 · <Link to="/settings">去设置 → 开发配置</Link>
            </>
          )}
        </p>
      </header>

      {empty ? (
        <div className="chat-hero">
          <h2>Kingwork 一动，工作轻松</h2>
          <p className="muted">
            {liveConfigured
              ? '用自然语言查客户 / 订单；换 ERP 账号会切换到该账号自己的对话线程。'
              : '请先到设置页配置模型 API，再回来聊天。'}
          </p>
          {liveConfigured ? (
            <div className="example-row">
              {EXAMPLES.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="example-chip"
                  disabled={sending}
                  onClick={() => void sendText(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="message-list">
          {messages.map((m) => (
            <div key={m.id} className={`bubble bubble-${m.role}`}>
              <div className="bubble-role">
                {m.role === 'user'
                  ? '你'
                  : m.role === 'assistant'
                    ? 'Kingwork'
                    : m.role === 'tool'
                      ? '工具'
                      : '系统'}
              </div>
              <div className="bubble-content">{m.content}</div>
            </div>
          ))}
          {sending ? (
            <div className="bubble bubble-assistant">
              <div className="bubble-role">Kingwork</div>
              <div className="bubble-content muted">思考 / 调用工具中…</div>
            </div>
          ) : null}
        </div>
      )}

      <div className="composer-dock">
        {bindPrompt ? (
          <div className="user-bind-banner">
            <div>
              <strong>请先绑定{bindPrompt.connectorName || '连接器'}</strong>
              <span className="muted">
                {' '}
                — {bindPrompt.message}
                {bindPrompt.userId ? `（用户 ${bindPrompt.userId}）` : ''}
              </span>
            </div>
            <div className="form-actions">
              <button
                type="button"
                className="btn primary"
                disabled={bindBusy}
                onClick={() => void onBindFromChat()}
              >
                {bindBusy ? '打开中…' : `绑定${bindPrompt.connectorName || ''}`}
              </button>
              <Link to="/settings" className="btn">
                打开连接器设置
              </Link>
              <button type="button" className="btn" onClick={() => setBindPrompt(null)}>
                关闭
              </button>
            </div>
          </div>
        ) : null}
        {error ? <div className="composer-error">{error}</div> : null}
        <div className={liveConfigured ? 'composer' : 'composer disabled'}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={!liveConfigured || sending}
            placeholder={
              liveConfigured
                ? '例如：我有哪些客户？Enter 发送，Shift+Enter 换行'
                : '请先配置模型 API…'
            }
            rows={4}
          />
          <div className="composer-bar">
            <span className="muted">
              {liveConfigured ? `${liveConfig.baseUrl}` : '未连接模型'}
            </span>
            <button
              type="button"
              className="btn primary"
              disabled={!liveConfigured || sending || !input.trim()}
              onClick={() => void onSend()}
            >
              {sending ? '发送中…' : '发送'}
            </button>
          </div>
        </div>
        {!liveConfigured ? (
          <p className="muted foot-note">
            提示：打开 <Link to="/settings">设置 → 开发配置 → 模型与 API</Link> 保存并测试连接后再聊。
          </p>
        ) : null}
      </div>
    </div>
  )
}
