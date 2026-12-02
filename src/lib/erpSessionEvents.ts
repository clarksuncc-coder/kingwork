/** 简易会话变更通知，供侧栏登录后刷新 */

const EVENT = 'kingwork-erp-session-changed'

export function notifyErpSessionChanged(): void {
  window.dispatchEvent(new Event(EVENT))
}

export function onErpSessionChanged(handler: () => void): () => void {
  window.addEventListener(EVENT, handler)
  return () => window.removeEventListener(EVENT, handler)
}
