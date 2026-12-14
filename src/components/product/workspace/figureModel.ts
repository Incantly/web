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
  readonly color?: string
}

const SLIDER_DEF_RE = /\bin\s+(-?\d+(?:\.\d+)?)\s*\.\.\s*(-?\d+(?:\.\d+)?)(?:\s+step\s+(\d+(?:\.\d+)?))?/i
const SLIDER_LINE_RE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(-?\d+(?:\.\d+)?)\s+in\s+(-?\d+(?:\.\d+)?)\s*\.\.\s*(-?\d+(?:\.\d+)?)(?:\s+step\s+(\d+(?:\.\d+)?))?(?:.*color\s*=\s*"?([#A-Za-z0-9(),.\s-]+?)"?(?:,|$))?/i

/** Converts a Solutus RGBA color object to a CSS rgb() string when it is not the default neutral grey. */
export function solutusColorToCss(color: unknown): string | undefined {
  if (!color || typeof color !== 'object') return undefined
  const c = color as { r?: unknown; g?: unknown; b?: unknown }
  if (typeof c.r !== 'number' || typeof c.g !== 'number' || typeof c.b !== 'number') return undefined
  // Neutral default grey in Solutus kernel is rgb(107, 114, 128); leave uncolored so theme accent applies.
  if (c.r === 107 && c.g === 114 && c.b === 128) return undefined
  return `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`
}

/** Extracts a slider spec from a Solutus free Number definition like `d = 0.3 in 0..2`. */
export function parseFigureSlider(
  name: string,
  definition: string | undefined,
  value: unknown,
  color?: string,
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
  return { name, value, min, max, step, ...(color ? { color } : {}) }
}

/** Parses standalone slider definitions from a `controls`-mode Solutus script. */
export function parseSlidersFromScript(script: string): FigureSlider[] {
  const sliders: FigureSlider[] = []
  for (const line of script.split('\n')) {
    const match = SLIDER_LINE_RE.exec(line)
    if (!match) continue
    const name = match[1]
    const value = Number(match[2])
    const min = Number(match[3])
    const max = Number(match[4])
    if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) continue
    const explicitStep = match[5] ? Number(match[5]) : null
    const span = max - min
    const step = explicitStep && Number.isFinite(explicitStep) && explicitStep > 0
      ? explicitStep
      : Number((span / 100).toPrecision(2)) || 0.01
    const color = match[6]?.trim()
    sliders.push({ name, value, min, max, step, ...(color ? { color } : {}) })
  }
  return sliders
}
