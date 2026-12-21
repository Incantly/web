import { describe, expect, it } from 'vitest'
import { clockTime, sourceChipCopy } from './sourceChipModel'

describe('sourceChipModel', () => {
  it('labels a file citation with its page and opens the file', () => {
    const copy = sourceChipCopy({ title: 'Cell cycle lecture', page: 4, sourceId: 's1', kind: 'SOURCE' })
    expect(copy.label).toBe('Cell cycle lecture · p. 4')
    expect(copy.kind).toBe('Your file')
    expect(copy.where).toEqual(['Page 4'])
    expect(copy.open).toEqual({ kind: 'source', sourceId: 's1' })
  })

  it('prefers a note, shortens long titles, and shows times and headings', () => {
    const copy = sourceChipCopy({ title: 'A very long note title that keeps on going', noteId: 'n1', startMs: 125000, headingPath: ['Mitosis', 'Anaphase'] })
    expect(copy.label).toBe('A very long note title that… · 2:05')
    expect(copy.kind).toBe('Your note')
    expect(copy.where).toEqual(['At 2:05', 'Mitosis › Anaphase'])
    expect(copy.open).toEqual({ kind: 'note', noteId: 'n1' })
  })

  it('opens only http(s) web pages, and has nothing to open otherwise', () => {
    expect(sourceChipCopy({ title: 'Page', kind: 'WEB', url: 'https://example.com/a' }).open).toEqual({ kind: 'web', url: 'https://example.com/a' })
    expect(sourceChipCopy({ title: 'Page', kind: 'WEB', url: 'javascript:alert(1)' }).open).toBeNull()
    expect(sourceChipCopy({}).label).toBe('Source')
  })

  it('formats clock times', () => {
    expect(clockTime(0)).toBe('0:00')
    expect(clockTime(3_725_000)).toBe('1:02:05')
  })
})
