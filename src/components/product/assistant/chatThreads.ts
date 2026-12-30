import type { Turn } from './aiModel'

export type ChatThreadMeta = {
  id: string
  title: string
  createdAt: number
  updatedAt: number
}

export type ChatThreadIndex = {
  activeId: string
  threads: ChatThreadMeta[]
}

const MAX_THREADS_PER_SCOPE = 30
const MAX_TURNS_PER_THREAD = 60
const DEFAULT_TITLE = 'New chat'

function indexKey(userId: string, scopeKey: string) {
  return `incantly:assistant:threads:${userId}:${scopeKey}`
}

export function threadTurnsKey(userId: string, scopeKey: string, threadId: string) {
  return `incantly:assistant:turns:${userId}:${scopeKey}:${threadId}`
}

function legacySessionKey(userId: string, scopeKey: string) {
  return `incantly:assistant:${userId}:${scopeKey}`
}

function newThreadId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function deriveThreadTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) return DEFAULT_TITLE
  return cleaned.length > 48 ? `${cleaned.slice(0, 47).trimEnd()}…` : cleaned
}

function makeEmptyThread(now = Date.now()): ChatThreadMeta {
  return { id: newThreadId(), title: DEFAULT_TITLE, createdAt: now, updatedAt: now }
}

function saveIndex(userId: string, scopeKey: string, index: ChatThreadIndex) {
  try {
    localStorage.setItem(indexKey(userId, scopeKey), JSON.stringify(index))
  } catch {
    /* ignore storage quota / privacy mode failures */
  }
}

export function loadThreadTurns(userId: string, scopeKey: string, threadId: string): Turn[] {
  try {
    const raw = localStorage.getItem(threadTurnsKey(userId, scopeKey, threadId))
    const turns = raw ? (JSON.parse(raw) as Turn[]) : []
    return Array.isArray(turns)
      ? turns.map((turn) =>
          turn.role === 'assistant' && turn.state === 'sending'
            ? { ...turn, state: 'failed', error: 'That request was interrupted. Ask again.' }
            : turn,
        )
      : []
  } catch {
    return []
  }
}

export function saveThreadTurns(userId: string, scopeKey: string, threadId: string, turns: Turn[]) {
  try {
    // Strip large base64 image payloads before persisting to localStorage so storage quota is never exceeded.
    const compact = turns.slice(-MAX_TURNS_PER_THREAD).map((turn) => {
      if (turn.role === 'user' && turn.images?.length) {
        const { images: _drop, ...rest } = turn
        return rest
      }
      if (turn.role === 'assistant' && turn.request?.images?.length) {
        const { images: _drop, ...restReq } = turn.request
        return { ...turn, request: restReq }
      }
      return turn
    })
    localStorage.setItem(threadTurnsKey(userId, scopeKey, threadId), JSON.stringify(compact))
  } catch {
    /* ignore storage quota / privacy mode failures */
  }
}

/**
 * Loads the note/scope's multi-chat index from localStorage, migrating any legacy single-thread
 * sessionStorage conversation on first open so existing chats are preserved seamlessly.
 */
export function loadThreadIndex(userId: string, scopeKey: string): ChatThreadIndex {
  try {
    const raw = localStorage.getItem(indexKey(userId, scopeKey))
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ChatThreadIndex>
      if (Array.isArray(parsed.threads) && parsed.threads.length > 0) {
        const activeId =
          typeof parsed.activeId === 'string' && parsed.threads.some((t) => t.id === parsed.activeId)
            ? parsed.activeId
            : parsed.threads[0]!.id
        return { activeId, threads: parsed.threads }
      }
    }
  } catch {
    /* fall through to fresh index */
  }

  // One-time migration from legacy sessionStorage single-thread key
  const fresh = makeEmptyThread()
  try {
    const legacyRaw = sessionStorage.getItem(legacySessionKey(userId, scopeKey))
    if (legacyRaw) {
      const legacyTurns = JSON.parse(legacyRaw) as Turn[]
      if (Array.isArray(legacyTurns) && legacyTurns.length > 0) {
        const firstUser = legacyTurns.find((turn) => turn.role === 'user')
        if (firstUser && firstUser.role === 'user') {
          fresh.title = deriveThreadTitle(firstUser.text)
        }
        saveThreadTurns(userId, scopeKey, fresh.id, legacyTurns)
        sessionStorage.removeItem(legacySessionKey(userId, scopeKey))
      }
    }
  } catch {
    /* ignore migration read errors */
  }

  const initial: ChatThreadIndex = { activeId: fresh.id, threads: [fresh] }
  saveIndex(userId, scopeKey, initial)
  return initial
}

/** True when a thread has no saved messages yet. */
export function isEmptyThread(userId: string, scopeKey: string, thread: ChatThreadMeta): boolean {
  return thread.title === DEFAULT_TITLE && loadThreadTurns(userId, scopeKey, thread.id).length === 0
}

/**
 * Starts a new empty chat thread for this note/scope and switches to it.
 * If an empty unsent thread already exists, reuses it so empty "New chat" rows never pile up.
 */
export function createNewThread(userId: string, scopeKey: string, current: ChatThreadIndex): ChatThreadIndex {
  const existingEmpty = current.threads.find((t) => isEmptyThread(userId, scopeKey, t))
  if (existingEmpty) {
    if (current.activeId === existingEmpty.id) return current
    const next: ChatThreadIndex = { ...current, activeId: existingEmpty.id }
    saveIndex(userId, scopeKey, next)
    return next
  }
  const thread = makeEmptyThread()
  const kept = [thread, ...current.threads].slice(0, MAX_THREADS_PER_SCOPE)
  const dropped = current.threads.slice(MAX_THREADS_PER_SCOPE - 1)
  for (const old of dropped) {
    try {
      localStorage.removeItem(threadTurnsKey(userId, scopeKey, old.id))
    } catch {
      /* ignore */
    }
  }
  const next: ChatThreadIndex = { activeId: thread.id, threads: kept }
  saveIndex(userId, scopeKey, next)
  return next
}

/** Switches the active thread for this note/scope. */
export function switchThread(userId: string, scopeKey: string, current: ChatThreadIndex, threadId: string): ChatThreadIndex {
  if (!current.threads.some((t) => t.id === threadId)) return current
  const next: ChatThreadIndex = { ...current, activeId: threadId }
  saveIndex(userId, scopeKey, next)
  return next
}

/** Auto-titles an untitled thread from its first user message and bumps `updatedAt`. */
export function recordThreadActivity(
  userId: string,
  scopeKey: string,
  current: ChatThreadIndex,
  threadId: string,
  firstMessageText?: string,
): ChatThreadIndex {
  const now = Date.now()
  const updated = current.threads.map((thread) => {
    if (thread.id !== threadId) return thread
    const title =
      thread.title === DEFAULT_TITLE && firstMessageText
        ? deriveThreadTitle(firstMessageText)
        : thread.title
    return { ...thread, title, updatedAt: now }
  })
  // Keep most recently updated thread near the top
  updated.sort((a, b) => b.updatedAt - a.updatedAt)
  const next: ChatThreadIndex = { activeId: current.activeId, threads: updated }
  saveIndex(userId, scopeKey, next)
  return next
}

/**
 * Deletes a single chat thread and its stored messages.
 * If the deleted thread was active, selects the next most-recent thread (or creates a fresh empty one).
 */
export function removeThread(userId: string, scopeKey: string, current: ChatThreadIndex, threadId: string): ChatThreadIndex {
  try {
    localStorage.removeItem(threadTurnsKey(userId, scopeKey, threadId))
  } catch {
    /* ignore */
  }
  const remaining = current.threads.filter((t) => t.id !== threadId)
  if (remaining.length === 0) {
    const fresh = makeEmptyThread()
    const next: ChatThreadIndex = { activeId: fresh.id, threads: [fresh] }
    saveIndex(userId, scopeKey, next)
    return next
  }
  const activeId = current.activeId === threadId ? remaining[0]!.id : current.activeId
  const next: ChatThreadIndex = { activeId, threads: remaining }
  saveIndex(userId, scopeKey, next)
  return next
}
