import { describe, expect, it } from 'vitest'
import { hasLiveValues, splitLiveText, splitMathText } from './liveTextModel'

describe('liveTextModel', () => {
  it('splits live values out of text', () => {
    expect(splitLiveText('r1 = {{r2}} and s = {{ round(s1, 2) }}.')).toEqual([
      { kind: 'text', text: 'r1 = ' },
      { kind: 'live', name: 'r2' },
      { kind: 'text', text: ' and s = ' },
      { kind: 'live', name: 'round(s1, 2)' },
      { kind: 'text', text: '.' },
    ])
  })

  it('leaves plain text, empty braces and single braces alone', () => {
    expect(splitLiveText('no values')).toEqual([{ kind: 'text', text: 'no values' }])
    expect(splitLiveText('{{ }}')).toEqual([{ kind: 'text', text: '{{ }}' }])
    expect(splitLiveText('set {x}')).toEqual([{ kind: 'text', text: 'set {x}' }])
    expect(hasLiveValues('a {{b}}')).toBe(true)
    expect(hasLiveValues('a {b}')).toBe(false)
  })

  it('splits inline and display LaTeX math out of text', () => {
    expect(splitMathText('$(R-r)\\cos t$.')).toEqual([
      { kind: 'math', tex: '(R-r)\\cos t', display: false },
      { kind: 'text', text: '.' },
    ])
    expect(splitMathText('Area is $$\\pi r^2$$ and \\(x^2\\) or \\[a+b\\].')).toEqual([
      { kind: 'text', text: 'Area is ' },
      { kind: 'math', tex: '\\pi r^2', display: true },
      { kind: 'text', text: ' and ' },
      { kind: 'math', tex: 'x^2', display: false },
      { kind: 'text', text: ' or ' },
      { kind: 'math', tex: 'a+b', display: true },
      { kind: 'text', text: '.' },
    ])
  })

  it('does not treat currency amounts as LaTeX math', () => {
    expect(splitMathText('Costs $5 and $10 today.')).toEqual([
      { kind: 'text', text: 'Costs $5 and $10 today.' },
    ])
  })
})
