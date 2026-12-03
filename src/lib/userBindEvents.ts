export type UserBindRequiredDetail = {
  connectorId?: string
  connectorCode?: string
  connectorName?: string
  message: string
  bindUrl?: string
  userId?: string
}

const EVENT = 'kingwork:user-bind-required'

export function notifyUserBindRequired(detail: UserBindRequiredDetail): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail }))
}

export function onUserBindRequired(
  handler: (detail: UserBindRequiredDetail) => void,
): () => void {
  const listener = (e: Event) => {
    handler((e as CustomEvent<UserBindRequiredDetail>).detail)
  }
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}
