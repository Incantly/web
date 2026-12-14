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
