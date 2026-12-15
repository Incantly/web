import { describe, expect, it } from 'vitest'
import {
  clampFigureHeight,
  FIGURE_HEIGHT_DEFAULT,
  FIGURE_HEIGHT_MAX,
  FIGURE_HEIGHT_MIN,
  FIGURE_PROMPT_MAX,
  isSupportedFigureMode,
  normalizeFigurePrompt,
  resolveFigureMode,
} from './figureModel'

describe('figureModel', () => {
  it('validates and resolves supported Solutus figure modes', () => {
    expect(isSupportedFigureMode('figure')).toBe(true)
    expect(isSupportedFigureMode('graphing')).toBe(true)
    expect(isSupportedFigureMode('graphing3d')).toBe(true)
    expect(isSupportedFigureMode('unknown')).toBe(false)
    expect(resolveFigureMode('graphing3d')).toBe('graphing3d')
    expect(resolveFigureMode('bad')).toBe('figure')
    expect(resolveFigureMode(undefined)).toBe('figure')
  })

  it('clamps figure height to valid bounds', () => {
    expect(clampFigureHeight(undefined)).toBe(FIGURE_HEIGHT_DEFAULT)
    expect(clampFigureHeight(Number.NaN)).toBe(FIGURE_HEIGHT_DEFAULT)
    expect(clampFigureHeight(50)).toBe(FIGURE_HEIGHT_MIN)
    expect(clampFigureHeight(1500)).toBe(FIGURE_HEIGHT_MAX)
    expect(clampFigureHeight(360.4)).toBe(360)
  })

  it('normalizes and bounds Ask AI prompts', () => {
    expect(normalizeFigurePrompt('   ')).toBeNull()
    expect(normalizeFigurePrompt('  plot sin(x)  ')).toBe('plot sin(x)')
    const longPrompt = 'a'.repeat(FIGURE_PROMPT_MAX + 50)
    expect(normalizeFigurePrompt(longPrompt)).toHaveLength(FIGURE_PROMPT_MAX)
  })
})

import { parseFigureSlider } from './figureModel'

describe('parseFigureSlider', () => {
  it('extracts min, max, step, and value from a Solutus ranged number definition', () => {
    expect(parseFigureSlider('d', 'd = 0.3 in 0..2', 0.3)).toEqual({
      name: 'd',
      value: 0.3,
      min: 0,
      max: 2,
      step: 0.02,
    })
    expect(parseFigureSlider('n', 'n = 15 in 1..30 step 1', 15)).toEqual({
      name: 'n',
      value: 15,
      min: 1,
      max: 30,
      step: 1,
    })
    expect(parseFigureSlider('x', 'x = 5', 5)).toBeNull()
  })
})

import {
  applyAxisToScript,
  parseAxisFromScript,
  parseSlidersFromScript,
  solutusColorToCss,
} from './figureModel'

describe('parseSlidersFromScript and solutusColorToCss', () => {
  it('parses multi-line controls scripts with colors, human labels, and fallback colors', () => {
    const parsed = parseSlidersFromScript(
      [
        'r1 = 5 in 0..8 with color = #2563eb # Blue radius',
        'w2 = -2.5 in -5..5 step 0.5 with color = "#dc2626" # Red speed',
        'k = 2 in 0..10 # Plain parameter',
      ].join('\n'),
    )
    expect(parsed).toEqual([
      { name: 'r1', value: 5, min: 0, max: 8, step: 0.08, color: '#2563eb', label: 'Blue radius' },
      { name: 'w2', value: -2.5, min: -5, max: 5, step: 0.5, color: '#dc2626', label: 'Red speed' },
      { name: 'k', value: 2, min: 0, max: 10, step: 0.1, color: '#16a34a', label: 'Plain parameter' },
    ])
  })

  it('converts non-default Solutus RGBA colors to CSS rgb() and ignores default neutral grey', () => {
    expect(solutusColorToCss({ r: 37, g: 99, b: 235, a: 1 })).toBe('rgb(37, 99, 235)')
    expect(solutusColorToCss({ r: 107, g: 114, b: 128, a: 1 })).toBeUndefined()
  })
})

describe('axis number type script helpers', () => {
  it('parses and updates @xaxis and @yaxis directives cleanly', () => {
    const base = '@view -1 21 -200 4500\nf(x) = 200 * x'
    const withY = applyAxisToScript(base, 'yaxis', {
      type: 'currency:NGN',
      unit: '',
      label: 'Monthly Payment',
    })
    expect(withY).toContain('@yaxis currency NGN "Monthly Payment"')
    expect(parseAxisFromScript(withY, 'yaxis')).toEqual({
      type: 'currency:NGN',
      unit: '',
      label: 'Monthly Payment',
    })

    const withX = applyAxisToScript(withY, 'xaxis', {
      type: 'unit',
      unit: 'yr',
      label: 'Year',
    })
    expect(parseAxisFromScript(withX, 'xaxis')).toEqual({
      type: 'unit',
      unit: 'yr',
      label: 'Year',
    })

    const resetY = applyAxisToScript(withX, 'yaxis', {
      type: 'number',
      unit: '',
      label: '',
    })
    expect(resetY).not.toContain('@yaxis')
    expect(resetY).toContain('@xaxis unit "yr" "Year"')
  })
})
