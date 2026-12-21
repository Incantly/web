import { describe, expect, it, vi } from 'vitest'
import { evaluateLiveExpr, NoteParamsStore } from './noteParams'

describe('NoteParamsStore and evaluateLiveExpr', () => {
  it('broadcasts parameter changes to named and global subscribers with sourceId', () => {
    const store = new NoteParamsStore()
    const named = vi.fn()
    const all = vi.fn()
    const offNamed = store.subscribe('d', named)
    const offAll = store.subscribeAll(all)

    store.register({ name: 'd', value: 0.3, min: 0, max: 2, step: 0.02, color: '#2563eb', sourceId: 'fig_1' })
    expect(named).toHaveBeenCalledTimes(1)
    expect(all).toHaveBeenCalledTimes(1)

    store.set('d', 1.4, 'fig_2')
    expect(store.get('d')?.value).toBe(1.4)
    expect(store.get('d')?.color).toBe('#2563eb')
    expect(named).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'd', value: 1.4, sourceId: 'fig_2' }))

    offNamed()
    offAll()
    store.set('d', 1.8, 'fig_1')
    expect(named).toHaveBeenCalledTimes(2)
  })

  it('evaluates live expressions and inherits single-variable color tint', () => {
    const store = new NoteParamsStore()
    store.register({ name: 'r1', value: 5, color: '#2563eb', sourceId: 'fig_1' })
    store.register({ name: 'w2', value: -2.5, color: '#dc2626', sourceId: 'fig_1' })

    expect(evaluateLiveExpr('r1', store)).toEqual({ numeric: 5, formatted: '5', color: '#2563eb' })
    expect(evaluateLiveExpr('w2', store)).toEqual({ numeric: -2.5, formatted: '-2.5', color: '#dc2626' })
    expect(evaluateLiveExpr('round(r1 * 2.345, 1)', store)).toEqual({ numeric: 11.7, formatted: '11.7', color: '#2563eb' })
    expect(evaluateLiveExpr('r1 + w2', store)).toEqual({ numeric: 2.5, formatted: '2.5', color: undefined })
    expect(evaluateLiveExpr('unknownVar', store)).toBeNull()
  })
})
