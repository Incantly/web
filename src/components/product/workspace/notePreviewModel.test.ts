import { describe, expect, it } from 'vitest'
import { previewLines } from './notePreviewModel'
import { showSeeAll } from './homeModel'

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
      .toEqual([{ kind: 'figure', text: 'Pendulum' }, { kind: 'figure', text: 'Figure' }])
  })
  it('stops at the limit and tolerates unknown shapes', () => {
    expect(previewLines(doc, 1)).toHaveLength(1)
    expect(previewLines(null)).toEqual([])
    expect(previewLines('text')).toEqual([])
  })
})

describe('showSeeAll', () => {
  it('shows only when there are more than three', () => {
    expect(showSeeAll(3)).toBe(false)
    expect(showSeeAll(4)).toBe(true)
  })
})
