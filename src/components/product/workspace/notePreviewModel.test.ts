import { describe, expect, it } from 'vitest'
import { figureIdsOf, figurePreviewScript, previewLines } from './notePreviewModel'
import { nextSort, showSeeAll, sortSpaceNotes } from './homeModel'

const doc = {
  type: 'doc',
  content: [
    { id: 'a', type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Mountain  Top' }] },
    { id: 'b', type: 'paragraph', content: [{ type: 'text', text: 'Operating ' }, { type: 'text', text: 'systems' }] },
    { id: 'c', type: 'paragraph', content: [] },
    { id: 'd', type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Lecture I' }] }] }] },
  ],
}

describe('previewLines', () => {
  it('reads headings, paragraphs and list items in order, skipping empty ones', () => {
    expect(previewLines(doc)).toEqual([
      { kind: 'heading', text: 'Mountain Top' },
      { kind: 'text', text: 'Operating systems' },
      { kind: 'item', text: 'Lecture I' },
    ])
  })
  it('shows a live figure as a figure line with its title', () => {
    expect(previewLines({ content: [{ type: 'figure', attrs: { figureId: 'f', title: 'Pendulum' } }, { type: 'figure', attrs: {} }] }))
      .toEqual([{ kind: 'figure', text: 'Pendulum', figureId: 'f' }, { kind: 'figure', text: 'Figure' }])
  })
  it('lists every figure id once and puts slider panels before a figure', () => {
    expect(figureIdsOf({ content: [{ type: 'figure', attrs: { figureId: 'a' } }, { type: 'p', content: [{ type: 'figure', attrs: { figureId: 'b' } }] }, { type: 'figure', attrs: { figureId: 'a' } }] })).toEqual(['a', 'b'])
    const all = [{ id: 'c', mode: 'controls', script: '# incantly 1 mode=controls\nr1 = Slider(1, 10)' }, { id: 'g', mode: 'figure', script: '# incantly 1\nc = Circle((0, 0), r1)' }]
    expect(figurePreviewScript(all[1], all)).toBe('r1 = Slider(1, 10)\nc = Circle((0, 0), r1)')
  })
  it('draws a figure to SVG headless', async () => {
    const { createHeadlessApp, exportFigure } = await import('@incantly/sdk')
    const app = createHeadlessApp({ mode: 'figure', size: { width: 480, height: 300 } })
    app.run('O = (0, 0)\nc = Circle(O, 5)')
    const result = await exportFigure(app, { format: 'svg', width: 480, height: 300 })
    expect('ok' in result && result.ok && result.text?.includes('<svg')).toBe(true)
  })
  it('stops at the limit and tolerates unknown shapes', () => {
    expect(previewLines(doc, 1)).toHaveLength(1)
    expect(previewLines(null)).toEqual([])
    expect(previewLines('text')).toEqual([])
  })
})

describe('sortSpaceNotes', () => {
  const notes = [
    { id: 'b', title: 'beta', createdAt: '2026-01-03T00:00:00Z', updatedAt: '2026-01-04T00:00:00Z' },
    { id: 'a', title: 'Alpha', createdAt: '2026-01-05T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' },
    { id: 'h', title: 'Zed', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' },
  ]
  it('flips direction on the same column and starts fresh on a new one', () => {
    expect(nextSort({ by: 'updated', dir: 'desc' }, 'updated')).toEqual({ by: 'updated', dir: 'asc' })
    expect(nextSort({ by: 'updated', dir: 'desc' }, 'name')).toEqual({ by: 'name', dir: 'asc' })
    expect(sortSpaceNotes(notes, null, 'name', 'desc').map((n) => n.id)).toEqual(['h', 'b', 'a'])
  })
  it('keeps the home note first in every order', () => {
    expect(sortSpaceNotes(notes, 'h', 'updated').map((n) => n.id)).toEqual(['h', 'b', 'a'])
    expect(sortSpaceNotes(notes, 'h', 'created').map((n) => n.id)).toEqual(['h', 'a', 'b'])
    expect(sortSpaceNotes(notes, 'h', 'name').map((n) => n.id)).toEqual(['h', 'a', 'b'])
  })
})

describe('showSeeAll', () => {
  it('shows only when there are more than three', () => {
    expect(showSeeAll(3)).toBe(false)
    expect(showSeeAll(4)).toBe(true)
  })
})
