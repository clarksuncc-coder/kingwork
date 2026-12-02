export type LarkBindRequiredDetail = {
  message: string
  bindUrl?: string
  userId?: string
}

const EVENT = 'kingwork:lark-bind-required'

export function notifyLarkBindRequired(detail: LarkBindRequiredDetail): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail }))
}

export function onLarkBindRequired(
  handler: (detail: LarkBindRequiredDetail) => void,
): () => void {
  const listener = (e: Event) => {
    handler((e as CustomEvent<LarkBindRequiredDetail>).detail)
  }
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}
