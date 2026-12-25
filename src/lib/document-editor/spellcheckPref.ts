const PREF_EVENT = 'incantly:spellcheck-pref'
const DICT_EVENT = 'incantly:spellcheck-dict'
const MAX_DICT_WORDS = 500

export function spellcheckPrefKey(userId: string): string {
  return `incantly:spellcheck-enabled:${userId}`
}

export function spellcheckDictKey(userId: string): string {
  return `incantly:spellcheck-dict:${userId}`
}

export function readSpellcheckEnabled(userId: string): boolean {
  if (typeof window === 'undefined') return true
  try {
    const saved = window.localStorage.getItem(spellcheckPrefKey(userId))
    return saved === null ? true : saved === 'true'
  } catch {
    return true
  }
}

export function writeSpellcheckEnabled(userId: string, enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(spellcheckPrefKey(userId), String(enabled))
    window.dispatchEvent(new CustomEvent(PREF_EVENT, { detail: { userId, enabled } }))
  } catch {
    /* ignore storage failures */
  }
}

export function subscribeSpellcheckPref(
  userId: string,
  onChange: (enabled: boolean) => void,
): () => void {
  if (typeof window === 'undefined') return () => {}
  const key = spellcheckPrefKey(userId)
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
  window.addEventListener(PREF_EVENT, onCustom)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(PREF_EVENT, onCustom)
    window.removeEventListener('storage', onStorage)
  }
}

export function readSpellcheckDictionary(userId: string): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(spellcheckDictKey(userId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
  } catch {
    return []
  }
}

export function addSpellcheckDictionaryWord(userId: string, rawWord: string): string[] {
  const word = rawWord.trim()
  if (!word || typeof window === 'undefined') return readSpellcheckDictionary(userId)
  const existing = readSpellcheckDictionary(userId)
  const lower = word.toLowerCase()
  if (existing.some((w) => w.toLowerCase() === lower)) return existing
  const next = [...existing, word].slice(-MAX_DICT_WORDS)
  try {
    window.localStorage.setItem(spellcheckDictKey(userId), JSON.stringify(next))
    window.dispatchEvent(new CustomEvent(DICT_EVENT, { detail: { userId, words: next } }))
  } catch {
    /* ignore storage failures */
  }
  return next
}

export function subscribeSpellcheckDictionary(
  userId: string,
  onChange: (words: string[]) => void,
): () => void {
  if (typeof window === 'undefined') return () => {}
  const key = spellcheckDictKey(userId)
  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<{ userId?: string; words?: string[] }>).detail
    if (detail?.userId === userId && Array.isArray(detail.words)) {
      onChange(detail.words)
    }
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === key) onChange(readSpellcheckDictionary(userId))
  }
  window.addEventListener(DICT_EVENT, onCustom)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(DICT_EVENT, onCustom)
    window.removeEventListener('storage', onStorage)
  }
}
