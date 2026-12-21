import { describe, expect, it } from 'vitest'
import { ART_NAMES, ART_RECIPES, artFor, createArtJob, fanSlot, hashString, parseColorList, parseHex, rng, sheetJitter, FRONT_PATH, FRONT_HEIGHT } from './glassArtModel'
import { spaceFolderMeta, spaceFolderNotes } from './homeModel'

describe('parseHex and parseColorList', () => {
  it('reads long and short hex', () => {
    expect(parseHex('#ff8a5c')).toEqual([255, 138, 92])
    expect(parseHex(' #fff ')).toEqual([255, 255, 255])
  })
  it('falls back to grey for anything else', () => {
    expect(parseHex('red')).toEqual([128, 128, 128])
  })
  it('splits a token list and needs two colors', () => {
    expect(parseColorList('#000000, #ffffff')).toEqual([[0, 0, 0], [255, 255, 255]])
    expect(parseColorList('')).toHaveLength(2)
  })
})

describe('seeded helpers', () => {
  it('rng repeats for one seed and stays in [0, 1)', () => {
    const a = rng(7), b = rng(7)
    const values = Array.from({ length: 50 }, () => a())
    expect(values).toEqual(Array.from({ length: 50 }, () => b()))
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true)
  })
  it('hashString is stable and artFor picks a known art', () => {
    expect(hashString('space-1')).toBe(hashString('space-1'))
    expect(ART_NAMES).toContain(artFor('space-1'))
  })
  it('sheetJitter stays small', () => {
    const { x, turn } = sheetJitter('note-1')
    expect(Math.abs(x)).toBeLessThanOrEqual(5)
    expect(Math.abs(turn)).toBeLessThanOrEqual(1.6)
  })
})

describe('fanSlot', () => {
  it('spreads sheets from -1 to 1 and centres one sheet', () => {
    expect(fanSlot(0, 1)).toBe(0)
    expect([0, 1, 2].map((i) => fanSlot(i, 3))).toEqual([-1, 0, 1])
  })
})

describe('createArtJob', () => {
  it('paints in steps and fills every pixel opaque', () => {
    const job = createArtJob(24, 16, ART_RECIPES.ember, parseColorList('#000000, #ff0000, #ffffff'), 3)
    let steps = 0
    while (!job.step(2)) steps++
    expect(steps).toBeGreaterThan(0)
    expect(job.pixels).toHaveLength(24 * 16 * 4)
    for (let i = 3; i < job.pixels.length; i += 4) expect(job.pixels[i]).toBe(255)
  })
  it('gives the same picture for the same seed', () => {
    const paint = () => { const job = createArtJob(12, 12, ART_RECIPES.aurora, parseColorList('#102030, #f0e0d0'), 9); while (!job.step(4)); return Array.from(job.pixels) }
    expect(paint()).toEqual(paint())
  })
})

describe('folder geometry', () => {
  it('closes the front glass at its own height', () => {
    expect(FRONT_PATH).toContain(`L22 ${FRONT_HEIGHT}`)
  })
})

describe('Space folder sheets', () => {
  const notes = [
    { id: 'a', title: 'A', updatedAt: '2026-01-01T00:00:00Z' },
    { id: 'b', title: 'B', updatedAt: '2026-03-01T00:00:00Z' },
    { id: 'home', title: 'Home', updatedAt: '2025-01-01T00:00:00Z' },
  ]
  it('puts the home note first, then newest first', () => {
    expect(spaceFolderNotes(notes, 'home').map((n) => n.id)).toEqual(['home', 'b', 'a'])
    expect(spaceFolderNotes(notes, null, 2).map((n) => n.id)).toEqual(['b', 'a'])
  })
  it('labels the count', () => {
    expect(spaceFolderMeta(null)).toBe('Loading…')
    expect(spaceFolderMeta(1)).toBe('1 note')
    expect(spaceFolderMeta(4)).toBe('4 notes')
  })
})
