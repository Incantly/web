import { beforeEach, describe, expect, it } from 'vitest'
import {
  createNewThread,
  deriveThreadTitle,
  loadThreadIndex,
  loadThreadTurns,
  recordThreadActivity,
  removeThread,
  saveThreadTurns,
  switchThread,
} from './chatThreads'
import type { Turn } from './aiModel'

class MemoryStorage implements Storage {
  private store = new Map<string, string>()
  get length() { return this.store.size }
  clear() { this.store.clear() }
  getItem(key: string) { return this.store.get(key) ?? null }
  key(index: number) { return [...this.store.keys()][index] ?? null }
  removeItem(key: string) { this.store.delete(key) }
  setItem(key: string, value: string) { this.store.set(key, value) }
}

describe('chatThreads', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true })
    Object.defineProperty(globalThis, 'sessionStorage', { value: new MemoryStorage(), configurable: true })
  })

  it('creates an initial thread and supports creating, switching, titling, and deleting threads', () => {
    const initial = loadThreadIndex('u1', 'note:n1')
    expect(initial.threads).toHaveLength(1)
    expect(initial.threads[0]!.title).toBe('New chat')

    const titled = recordThreadActivity('u1', 'note:n1', initial, initial.activeId, 'Explain orbital mechanics clearly')
    expect(titled.threads[0]!.title).toBe('Explain orbital mechanics clearly')

    const withSecond = createNewThread('u1', 'note:n1', titled)
    expect(withSecond.threads).toHaveLength(2)
    expect(withSecond.activeId).toBe(withSecond.threads[0]!.id)
    expect(withSecond.threads[0]!.title).toBe('New chat')

    const switched = switchThread('u1', 'note:n1', withSecond, initial.activeId)
    expect(switched.activeId).toBe(initial.activeId)

    const sampleTurns: Turn[] = [{ id: '1', role: 'user', text: 'Hello' }]
    saveThreadTurns('u1', 'note:n1', initial.activeId, sampleTurns)
    expect(loadThreadTurns('u1', 'note:n1', initial.activeId)).toHaveLength(1)

    const afterDelete = removeThread('u1', 'note:n1', switched, initial.activeId)
    expect(afterDelete.threads).toHaveLength(1)
    expect(afterDelete.activeId).toBe(withSecond.threads[0]!.id)
    expect(loadThreadTurns('u1', 'note:n1', initial.activeId)).toEqual([])
  })

  it('creates a fresh empty thread when the last remaining thread is deleted', () => {
    const initial = loadThreadIndex('u1', 'note:n2')
    const afterDelete = removeThread('u1', 'note:n2', initial, initial.activeId)
    expect(afterDelete.threads).toHaveLength(1)
    expect(afterDelete.activeId).not.toBe(initial.activeId)
    expect(afterDelete.threads[0]!.title).toBe('New chat')
  })

  it('migrates legacy sessionStorage turns into the first multi-chat thread', () => {
    const legacyTurns: Turn[] = [{ id: 't1', role: 'user', text: 'What is Newton’s second law?' }]
    sessionStorage.setItem('incantly:assistant:u1:note:legacy', JSON.stringify(legacyTurns))

    const migrated = loadThreadIndex('u1', 'note:legacy')
    expect(migrated.threads).toHaveLength(1)
    expect(migrated.threads[0]!.title).toBe('What is Newton’s second law?')
    expect(loadThreadTurns('u1', 'note:legacy', migrated.activeId)).toEqual(legacyTurns)
    expect(sessionStorage.getItem('incantly:assistant:u1:note:legacy')).toBeNull()
  })

  it('truncates long first messages cleanly for thread titles', () => {
    const long = 'Can you summarize all five chapters of my organic chemistry notes and quiz me on mechanisms?'
    const title = deriveThreadTitle(long)
    expect(title.length).toBeLessThanOrEqual(48)
    expect(title.endsWith('…')).toBe(true)
  })
})
