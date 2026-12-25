const EVENT_NAME = 'incantly:autocomplete-pref'

export function autocompletePrefKey(userId: string): string {
  return `incantly:autocomplete-enabled:${userId}`
}

export function readAutocompleteEnabled(userId: string): boolean {
  if (typeof window === 'undefined') return true
  try {
    const saved = window.localStorage.getItem(autocompletePrefKey(userId))
    return saved === null ? true : saved === 'true'
  } catch {
    return true
  }
}

export function writeAutocompleteEnabled(userId: string, enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(autocompletePrefKey(userId), String(enabled))
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { userId, enabled } }))
  } catch {
    /* ignore storage failures */
  }
}

export function subscribeAutocompletePref(
  userId: string,
  onChange: (enabled: boolean) => void,
): () => void {
  if (typeof window === 'undefined') return () => {}
  const key = autocompletePrefKey(userId)
  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<{ userId?: string; enabled?: boolean }>).detail
    if (detail?.userId === userId && typeof detail.enabled === 'boolean') {
      onChange(detail.enabled)
    }
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === key) {
      onChange(event.newValue === null ? true : event.newValue === 'true')
    }
  }
  window.addEventListener(EVENT_NAME, onCustom)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT_NAME, onCustom)
    window.removeEventListener('storage', onStorage)
  }
}
