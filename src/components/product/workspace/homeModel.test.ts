import { describe, expect, it } from 'vitest'
import { START_ITEMS, continueCounts, continueItems, homeSpaces } from './homeModel'
import type { NoteRecord, SpaceRecord } from './model'

const note = (id: string, updatedAt: number, title = id): NoteRecord => ({ id, title, updatedAt, spaceId: null, currentRevisionId: null, shared: false })
const space = (id: string, updatedAt: number, status: SpaceRecord['status'] = 'ACTIVE'): SpaceRecord => ({ id, name: id, description: null, icon: null, cover: null, homeNoteId: null, status, retentionHold: false, updatedAt })

describe('START_ITEMS', () => {
  it('lists note, notebook, whiteboard and import in that order', () => {
    expect(START_ITEMS.map((item) => item.action)).toEqual(['note', 'notebook', 'whiteboard', 'import'])
  })
  it('keeps boards off until they are wired in', () => {
    expect(START_ITEMS.filter((item) => !item.available).map((item) => item.action)).toEqual(['notebook', 'whiteboard'])
  })
})

describe('continueItems', () => {
  const notes = [note('a', 1), note('b', 3), note('c', 2, '')]
  it('sorts newest first and names untitled notes', () => {
    expect(continueItems(notes, 'all').map((item) => item.id)).toEqual(['b', 'c', 'a'])
    expect(continueItems(notes, 'notes').find((item) => item.id === 'c')?.title).toBe('Untitled note')
  })
  it('cuts to the limit', () => {
    expect(continueItems(notes, 'all', 2)).toHaveLength(2)
  })
  it('has no boards yet', () => {
    expect(continueItems(notes, 'boards')).toEqual([])
    expect(continueCounts(notes)).toEqual({ all: 3, notes: 3, boards: 0 })
  })
  it('does not reorder the input', () => {
    continueItems(notes, 'all')
    expect(notes.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('homeSpaces', () => {
  it('keeps active Spaces, newest first, up to the limit', () => {
    const spaces = [space('old', 1), space('gone', 9, 'ARCHIVED'), space('new', 5), space('mid', 3)]
    expect(homeSpaces(spaces, 2).map((item) => item.id)).toEqual(['new', 'mid'])
  })
})
