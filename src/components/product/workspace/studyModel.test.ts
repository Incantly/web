import { describe, expect, it } from 'vitest'
import { QUICK_DECK_TITLE_MAX, nextStudySort, quickDeckRequest, sortStudyItems, studyMoveTargets, studyStatus, studyTypeMeta } from './studyModel'

describe('studyTypeMeta', () => {
  it('names every artifact type and falls back for unknown ones', () => {
    expect(studyTypeMeta('ROADMAP').label).toBe('Roadmap')
    expect(studyTypeMeta('FLASHCARD_DECK').label).toBe('Flashcards')
    expect(studyTypeMeta('LESSON_PLAN').label).toBe('Lesson plan')
    expect(studyTypeMeta('MIND_MAP')).toEqual({ label: 'Study item', icon: 'sparkles' })
  })
})

describe('studyStatus', () => {
  it('maps artifact statuses to labels', () => {
    expect(studyStatus({ status: 'READY' }).label).toBe('Ready')
    expect(studyStatus({ status: 'GENERATING' }).label).toBe('Making')
    expect(studyStatus({ status: 'FAILED' })).toEqual({ label: 'Failed', tone: 'danger' })
    expect(studyStatus({ status: 'ARCHIVED' }).label).toBe('Archived')
  })

  it('says a generation waiting on the learner needs answers', () => {
    const waiting = { status: 'GENERATING' as const, latestGeneration: { id: 'g', mode: 'CREATE' as const, state: 'AWAITING_CLARIFICATION' as const } }
    expect(studyStatus(waiting)).toEqual({ label: 'Needs answers', tone: 'attention' })
  })
})

describe('sortStudyItems / nextStudySort', () => {
  const items = [
    { id: 'a', title: 'beta', updatedAt: '2026-01-02T00:00:00Z' },
    { id: 'b', title: 'Alpha 10', updatedAt: '2026-01-03T00:00:00Z' },
    { id: 'c', title: 'Alpha 9', updatedAt: '2026-01-01T00:00:00Z' },
  ]
  it('sorts by name with natural numbers, case-insensitively', () => {
    expect(sortStudyItems(items, 'name', 'asc').map((item) => item.id)).toEqual(['c', 'b', 'a'])
    expect(sortStudyItems(items, 'name', 'desc').map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })
  it('sorts by last updated without mutating the input', () => {
    expect(sortStudyItems(items, 'updated', 'desc').map((item) => item.id)).toEqual(['b', 'a', 'c'])
    expect(items[0].id).toBe('a')
  })
  it('flips the active column and starts a new one in its natural direction', () => {
    expect(nextStudySort({ by: 'updated', dir: 'desc' }, 'updated')).toEqual({ by: 'updated', dir: 'asc' })
    expect(nextStudySort({ by: 'updated', dir: 'desc' }, 'name')).toEqual({ by: 'name', dir: 'asc' })
    expect(nextStudySort({ by: 'name', dir: 'asc' }, 'updated')).toEqual({ by: 'updated', dir: 'desc' })
  })
})

describe('studyMoveTargets', () => {
  it('lists active Spaces other than the current one', () => {
    const spaces = [{ id: 's1', status: 'ACTIVE' as const }, { id: 's2', status: 'ARCHIVED' as const }, { id: 's3', status: 'ACTIVE' as const }]
    expect(studyMoveTargets(spaces, 's1').map((space) => space.id)).toEqual(['s3'])
    expect(studyMoveTargets(spaces, null).map((space) => space.id)).toEqual(['s1', 's3'])
  })
})

describe('quickDeckRequest', () => {
  it('scopes a deck to one note and titles it after the note', () => {
    const request = quickDeckRequest({ kind: 'NOTE', noteId: 'n1', name: '  Genetics  ' })
    expect(request?.scope).toEqual({ kind: 'NOTE', noteId: 'n1' })
    expect(request?.preferences.title).toBe('Genetics flashcards')
    expect(request?.preferences.cardTypes).toEqual(['BASIC'])
  })

  it('scopes a deck to a Space and leaves the title to the server when unnamed', () => {
    const request = quickDeckRequest({ kind: 'SPACE', spaceId: 's1' })
    expect(request?.scope).toEqual({ kind: 'SPACE', spaceId: 's1' })
    expect(request?.preferences).not.toHaveProperty('title')
  })

  it('caps long titles and refuses an empty target', () => {
    const request = quickDeckRequest({ kind: 'NOTE', noteId: 'n1', name: 'x'.repeat(300) })
    expect(request?.preferences.title?.length).toBe(QUICK_DECK_TITLE_MAX)
    expect(request?.preferences.title?.endsWith('…')).toBe(true)
    expect(quickDeckRequest({ kind: 'NOTE', noteId: '' })).toBeNull()
    expect(quickDeckRequest({ kind: 'SPACE', spaceId: '' })).toBeNull()
  })
})
