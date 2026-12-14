import type { AppModeId } from '@incantly/sdk'

export const FIGURE_HEIGHT_MIN = 160
export const FIGURE_HEIGHT_MAX = 900
export const FIGURE_HEIGHT_DEFAULT = 320
export const FIGURE_PROMPT_MAX = 2000

export interface FigureModeOption {
  readonly id: AppModeId
  readonly label: string
}

export const FIGURE_MODES: readonly FigureModeOption[] = [
  { id: 'figure', label: 'Figure' },
  { id: 'graphing', label: '2D Graph' },
  { id: 'graphing3d', label: '3D Space' },
]

export interface FigureHeightPreset {
  readonly id: 'compact' | 'standard' | 'tall'
  readonly label: string
  readonly height: number
}

export const FIGURE_HEIGHT_PRESETS: readonly FigureHeightPreset[] = [
  { id: 'compact', label: 'S', height: 240 },
  { id: 'standard', label: 'M', height: 340 },
  { id: 'tall', label: 'L', height: 480 },
]

export function isSupportedFigureMode(mode: string): mode is AppModeId {
  return FIGURE_MODES.some((item) => item.id === mode)
}

export function resolveFigureMode(mode: string | null | undefined): AppModeId {
  return typeof mode === 'string' && isSupportedFigureMode(mode) ? mode : 'figure'
}

export function clampFigureHeight(height: number | null | undefined): number {
  if (typeof height !== 'number' || !Number.isFinite(height)) return FIGURE_HEIGHT_DEFAULT
  return Math.max(FIGURE_HEIGHT_MIN, Math.min(FIGURE_HEIGHT_MAX, Math.round(height)))
}

export function normalizeFigurePrompt(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  return trimmed.slice(0, FIGURE_PROMPT_MAX)
}


export interface FigureSlider {
  readonly name: string
  readonly value: number
  readonly min: number
  readonly max: number
  readonly step: number
}

const SLIDER_DEF_RE = /\bin\s+(-?\d+(?:\.\d+)?)\s*\.\.\s*(-?\d+(?:\.\d+)?)(?:\s+step\s+(\d+(?:\.\d+)?))?/i

/** Extracts a slider spec from a Solutus free Number definition like `d = 0.3 in 0..2`. */
export function parseFigureSlider(
  name: string,
  definition: string | undefined,
  value: unknown,
): FigureSlider | null {
  if (!definition || typeof value !== 'number' || !Number.isFinite(value)) return null
  const match = SLIDER_DEF_RE.exec(definition)
  if (!match) return null
  const min = Number(match[1])
  const max = Number(match[2])
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null
  const explicitStep = match[3] ? Number(match[3]) : null
  const span = max - min
  const step = explicitStep && Number.isFinite(explicitStep) && explicitStep > 0
    ? explicitStep
    : Number((span / 100).toPrecision(2)) || 0.01
  return { name, value, min, max, step }
}
