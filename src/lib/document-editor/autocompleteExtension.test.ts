import { describe, expect, it } from 'vitest'
import {
  isSlashCommandContext,
  sliceMatchingGhost,
  splitNextWord,
} from './autocompleteExtension'

describe('autocompleteExtension helpers', () => {
  it('slices ghost text locally when the user types a matching prefix', () => {
    const next = sliceMatchingGhost(
      { text: 'produces ATP in cells', pos: 20 },
      'prod',
      24,
    )
    expect(next).toEqual({ text: 'uces ATP in cells', pos: 24 })
  })

  it('clears ghost text when the user types a non-matching character', () => {
    const next = sliceMatchingGhost(
      { text: 'produces ATP', pos: 20 },
      'x',
      21,
    )
    expect(next).toEqual({ text: '', pos: -1 })
  })

  it('clears ghost text once the user finishes typing the entire suggestion', () => {
    const next = sliceMatchingGhost({ text: 'ATP', pos: 20 }, 'ATP', 23)
    expect(next).toEqual({ text: '', pos: -1 })
  })

  it('splits the next word cleanly for Mod-ArrowRight partial acceptance', () => {
    expect(splitNextWord(' produces ATP in cells')).toEqual({
      word: ' produces',
      rest: ' ATP in cells',
    })
    expect(splitNextWord('ATP')).toEqual({ word: 'ATP', rest: '' })
  })

  it('detects active slash command queries so autocomplete does not clash with the slash menu', () => {
    expect(isSlashCommandContext('/')).toBe(true)
    expect(isSlashCommandContext('/head')).toBe(true)
    expect(isSlashCommandContext('Some text /table')).toBe(true)
    expect(isSlashCommandContext('Normal text without slash')).toBe(false)
    expect(isSlashCommandContext('Speed is 10 m/s in air')).toBe(false)
  })
})
