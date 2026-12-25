import { describe, expect, it } from 'vitest'
import {
  filterSpellcheckIssues,
  findExcludedRanges,
  isAllowedLintKind,
  type SpellcheckIssue,
} from './spellcheckEngine'

const makeIssue = (
  start: number,
  end: number,
  problemText: string,
  severity: 'spelling' | 'grammar' = 'spelling',
): SpellcheckIssue => ({
  start,
  end,
  severity,
  kindPretty: severity === 'spelling' ? 'Spelling' : 'Grammar',
  message: 'Test issue',
  problemText,
  suggestions: [{ replacement: 'fixed', kind: 'replace' }],
})

describe('spellcheckEngine helpers', () => {
  it('excludes inline LaTeX, display LaTeX, URLs, and email addresses', () => {
    const text =
      'See $x_1 + \\theta$ and $$\\int_0^1 f(x)dx$$ at https://incantly.xyz/foo or test@example.com'
    const ranges = findExcludedRanges(text)
    expect(ranges.length).toBe(4)

    const issues = [
      makeIssue(text.indexOf('\\theta'), text.indexOf('\\theta') + 6, '\\theta'),
      makeIssue(text.indexOf('incantly'), text.indexOf('incantly') + 8, 'incantly'),
      makeIssue(text.indexOf('test@'), text.indexOf('test@') + 16, 'test@example.com'),
    ]
    expect(filterSpellcheckIssues(text, issues, new Set())).toEqual([])
  })

  it('filters out ignored and personal dictionary words case-insensitively', () => {
    const text = 'Incantly uses Solutus for rendering.'
    const issues = [
      makeIssue(0, 8, 'Incantly'),
      makeIssue(14, 21, 'Solutus'),
    ]
    const filtered = filterSpellcheckIssues(
      text,
      issues,
      new Set(['incantly']),
    )
    expect(filtered).toHaveLength(1)
    expect(filtered[0]?.problemText).toBe('Solutus')
  })

  it('allows actionable spelling/grammar kinds and filters out noisy Readability/Style lints', () => {
    expect(isAllowedLintKind('Spelling')).toBe(true)
    expect(isAllowedLintKind('Typo')).toBe(true)
    expect(isAllowedLintKind('Grammar')).toBe(true)
    expect(isAllowedLintKind('Repetition')).toBe(true)
    expect(isAllowedLintKind('Readability')).toBe(false)
    expect(isAllowedLintKind('Style')).toBe(false)
    expect(isAllowedLintKind('Enhancement')).toBe(false)
    expect(isAllowedLintKind('Redundancy')).toBe(false)
  })
})
