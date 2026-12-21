import { describe, expect, it } from 'vitest'
import { AUTOSAVE_INITIAL, autosaveReducer, boardBackTarget, boardLabel, boardRows, boardSettings, boardsInSpace, newEndlessPageIds, newPlainPageIds, pagesToFix, saveStatusLabel, thumbnailWait, toBoardRecord, type AutosaveEvent, type AutosaveState } from './boardModel'

const dto = { id: 'b1', kind: 'NOTEBOOK' as const, title: '', spaceId: null, status: 'ACTIVE' as const, revision: 0, pageCount: 0, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z', trashedAt: null, thumbnailRevision: null }

const run = (events: AutosaveEvent[], from: AutosaveState = AUTOSAVE_INITIAL) => events.reduce(autosaveReducer, from)

describe('boardModel', () => {
  it('maps the API summary', () => {
    expect(toBoardRecord(dto)).toMatchObject({ id: 'b1', kind: 'notebook', updatedAt: Date.parse('2026-01-02T00:00:00Z') })
    expect(toBoardRecord({ ...dto, kind: 'WHITEBOARD' }).kind).toBe('whiteboard')
    expect(toBoardRecord(dto).thumbnailRevision).toBeNull()
    expect(toBoardRecord({ ...dto, thumbnailRevision: 4 }).thumbnailRevision).toBe(4)
  })
  it('sends a preview at most once per interval', () => {
    expect(thumbnailWait(null, 5000)).toBe(0)
    expect(thumbnailWait(1000, 4000)).toBe(7000)
    expect(thumbnailWait(1000, 11_000)).toBe(0)
    expect(thumbnailWait(1000, 30_000)).toBe(0)
  })
  it('labels an untitled board by kind', () => {
    expect(boardLabel('  ', 'notebook')).toBe('Untitled notebook')
    expect(boardLabel('Maths', 'whiteboard')).toBe('Maths')
  })
  it('sets pages and paper per kind', () => {
    expect(boardSettings('notebook')).toEqual({ pages: true, background: 'lines', layout: 'a4' })
    expect(boardSettings('whiteboard')).toEqual({ pages: false, background: 'none', layout: 'infinite' })
  })
  it('finds new plain pages only', () => {
    expect(newPlainPageIds([{ id: 'page:1', background: 'none' }, { id: 'page:2', background: 'grid' }, { id: 'shape:3', background: 'none' }])).toEqual(['page:1'])
  })
  it('lists a Space\'s boards newest first', () => {
    const a = { ...toBoardRecord(dto), id: 'a', spaceId: 's', updatedAt: 1 }
    const b = { ...a, id: 'b', updatedAt: 2 }
    const c = { ...a, id: 'c', spaceId: null }
    expect(boardsInSpace([a, b, c], 's').map((x) => x.id)).toEqual(['b', 'a'])
    expect(boardRows([a, c], 's')).toEqual([{ id: 'a', title: 'Untitled notebook', updatedAt: new Date(1).toISOString(), createdAt: new Date(Date.parse('2026-01-01T00:00:00Z')).toISOString(), board: a }])
  })
})

describe('autosave machine', () => {
  it('goes idle → dirty → saving → idle', () => {
    expect(run(['CHANGE', 'SAVE_START', 'SAVE_OK']).phase).toBe('idle')
  })
  it('queues one more save for an edit during a save', () => {
    const during = run(['CHANGE', 'SAVE_START', 'CHANGE', 'CHANGE'])
    expect(during).toEqual({ phase: 'saving', queued: true })
    expect(autosaveReducer(during, 'SAVE_OK').phase).toBe('dirty')
  })
  it('goes offline on failure and retries on change', () => {
    const offline = run(['CHANGE', 'SAVE_START', 'SAVE_FAILED'])
    expect(offline.phase).toBe('offline')
    expect(autosaveReducer(offline, 'CHANGE').phase).toBe('dirty')
  })
  it('stops for good on a conflict', () => {
    const conflict = run(['CHANGE', 'SAVE_START', 'CONFLICT'])
    expect(run(['CHANGE', 'RETRY', 'SAVE_START'], conflict).phase).toBe('conflict')
    expect(autosaveReducer(conflict, 'RELOAD')).toEqual(AUTOSAVE_INITIAL)
    expect(saveStatusLabel('conflict')).toBe('This board changed somewhere else')
  })

  it('gives a whiteboard plain paper and a notebook A4 sheets, and finds older pages to move over', () => {
    expect(boardSettings('whiteboard')).toMatchObject({ background: 'none', layout: 'infinite' })
    expect(boardSettings('notebook')).toMatchObject({ background: 'lines', layout: 'a4' })
    const pages = [{ id: 'page:1', background: 'dots', layout: 'infinite' }, { id: 'page:2', background: 'none', layout: 'a4' }]
    expect(pagesToFix('whiteboard', pages)).toEqual({ paper: ['page:1'], layout: [] })
    expect(pagesToFix('notebook', pages)).toEqual({ paper: [], layout: ['page:1'] })
    expect(newEndlessPageIds([{ id: 'page:3' }, { id: 'page:4', layout: 'letter' }, { id: 'shape:1' }])).toEqual(['page:3'])
  })
})

describe('boardBackTarget', () => {
  it('goes to the board Space, else Home', () => {
    expect(boardBackTarget('s1')).toBe('space:s1')
    expect(boardBackTarget(null)).toBe('home')
    expect(boardBackTarget(undefined)).toBe('home')
  })
})
