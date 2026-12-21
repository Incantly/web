import { describe, expect, it } from 'vitest'
import { hasLiveValues, splitLiveText } from './liveTextModel'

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
})
