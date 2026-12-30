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
  readonly label?: string
}

const SLIDER_DEF_RE = /\bin\s+(-?\d+(?:\.\d+)?)\s*\.\.\s*(-?\d+(?:\.\d+)?)(?:\s+step\s+(\d+(?:\.\d+)?))?/i
const SLIDER_LINE_RE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(-?\d+(?:\.\d+)?)\s+in\s+(-?\d+(?:\.\d+)?)\s*\.\.\s*(-?\d+(?:\.\d+)?)(?:\s+step\s+(\d+(?:\.\d+)?))?(.*)$/i
const SLIDER_COLOR_RE = /\bcolor\s*=\s*"?((?:#[0-9a-f]{3,8}|[a-z]+))"?/i
const SLIDER_COMMENT_RE = /\s+#\s+(.+)$/

const SLIDER_FALLBACK_PALETTE = [
  '#2563eb',
  '#dc2626',
  '#16a34a',
  '#9333ea',
  '#ea580c',
  '#0891b2',
] as const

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
  const seenNames = new Set<string>()
  let paletteIndex = 0
  for (const line of script.split('\n')) {
    const match = SLIDER_LINE_RE.exec(line)
    if (!match) continue
    const name = match[1]
    if (seenNames.has(name)) continue
    seenNames.add(name)
    const value = Number(match[2])
    const min = Number(match[3])
    const max = Number(match[4])
    if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) continue
    const explicitStep = match[5] ? Number(match[5]) : null
    const span = max - min
    const step = explicitStep && Number.isFinite(explicitStep) && explicitStep > 0
      ? explicitStep
      : Number((span / 100).toPrecision(2)) || 0.01
    const tail = match[6] ?? ''
    const commentMatch = SLIDER_COMMENT_RE.exec(tail)
    const label = commentMatch?.[1]?.trim() || undefined
    const withoutComment = commentMatch ? tail.slice(0, commentMatch.index) : tail
    const explicitColor = SLIDER_COLOR_RE.exec(withoutComment)?.[1]?.trim()
    const color = explicitColor ?? SLIDER_FALLBACK_PALETTE[paletteIndex % SLIDER_FALLBACK_PALETTE.length]
    paletteIndex += 1
    sliders.push({ name, value, min, max, step, color, ...(label ? { label } : {}) })
  }
  return sliders
}

export type AxisNumberTypeId =
  | 'number'
  | 'currency:USD'
  | 'currency:GBP'
  | 'currency:NGN'
  | 'currency:EUR'
  | 'percent'
  | 'compact'
  | 'pi'
  | 'scientific'
  | 'unit'

export interface AxisNumberTypeOption {
  readonly id: AxisNumberTypeId
  readonly label: string
}

export const AXIS_NUMBER_TYPE_OPTIONS: readonly AxisNumberTypeOption[] = [
  { id: 'number', label: 'Number' },
  { id: 'currency:USD', label: 'USD ($)' },
  { id: 'currency:GBP', label: 'GBP (£)' },
  { id: 'currency:NGN', label: 'NGN (₦)' },
  { id: 'currency:EUR', label: 'EUR (€)' },
  { id: 'percent', label: 'Percent (%)' },
  { id: 'compact', label: 'Compact (k/M)' },
  { id: 'pi', label: 'Radians (π)' },
  { id: 'scientific', label: 'Scientific' },
  { id: 'unit', label: 'Unit…' },
]

export interface AxisFormatDraft {
  readonly type: AxisNumberTypeId
  readonly unit: string
  readonly label: string
}

const DEFAULT_AXIS_DRAFT: AxisFormatDraft = { type: 'number', unit: '', label: '' }

function stripQuotes(token: string): string {
  return token.length >= 2 && token.startsWith('"') && token.endsWith('"')
    ? token.slice(1, -1)
    : token
}

function tokenizeDirectiveArgs(rest: string): string[] {
  const tokens: string[] = []
  const re = /"([^"]*)"|(\S+)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(rest)) !== null) {
    tokens.push(match[1] ?? match[2] ?? '')
  }
  return tokens
}

/** Reads `@xaxis ...` or `@yaxis ...` from a Solutus script into an editable draft. */
export function parseAxisFromScript(script: string, axis: 'xaxis' | 'yaxis'): AxisFormatDraft {
  const re = new RegExp(`^\\s*@${axis}\\s+(.+)$`, 'm')
  const match = re.exec(script)
  if (!match) return DEFAULT_AXIS_DRAFT
  const words = tokenizeDirectiveArgs(match[1].trim())
  const kind = words[0] ?? ''
  switch (kind) {
    case 'currency': {
      const code = (words[1] ?? 'USD').toUpperCase()
      const known: Record<string, AxisNumberTypeId> = {
        USD: 'currency:USD',
        '$': 'currency:USD',
        GBP: 'currency:GBP',
        '£': 'currency:GBP',
        NGN: 'currency:NGN',
        '₦': 'currency:NGN',
        EUR: 'currency:EUR',
        '€': 'currency:EUR',
      }
      return {
        type: known[code] ?? 'currency:USD',
        unit: '',
        label: stripQuotes(words[2] ?? ''),
      }
    }
    case 'percent':
    case 'compact':
    case 'pi':
    case 'scientific':
      return { type: kind, unit: '', label: stripQuotes(words[1] ?? '') }
    case 'unit':
      return { type: 'unit', unit: stripQuotes(words[1] ?? ''), label: stripQuotes(words[2] ?? '') }
    case 'label':
      return { type: 'number', unit: '', label: stripQuotes(words[1] ?? '') }
    case 'number':
      return { type: 'number', unit: '', label: stripQuotes(words[1] ?? '') }
    default:
      return DEFAULT_AXIS_DRAFT
  }
}

function sanitizeQuoted(value: string): string {
  return value.replace(/["\\\r\n]/g, ' ').trim()
}

/** Formats an `AxisFormatDraft` into a `@xaxis` / `@yaxis` directive line, or null when default. */
export function buildAxisDirectiveLine(
  axis: 'xaxis' | 'yaxis',
  draft: AxisFormatDraft,
): string | null {
  const cleanLabel = sanitizeQuoted(draft.label).slice(0, 48)
  const labelPart = cleanLabel ? ` "${cleanLabel}"` : ''

  if (draft.type.startsWith('currency:')) {
    const code = draft.type.slice('currency:'.length)
    return `@${axis} currency ${code}${labelPart}`
  }
  if (draft.type === 'unit') {
    const cleanUnit = sanitizeQuoted(draft.unit).slice(0, 16)
    if (!cleanUnit) return cleanLabel ? `@${axis} label "${cleanLabel}"` : null
    return `@${axis} unit "${cleanUnit}"${labelPart}`
  }
  if (draft.type === 'number') {
    return cleanLabel ? `@${axis} label "${cleanLabel}"` : null
  }
  return `@${axis} ${draft.type}${labelPart}`
}

/** Replaces or inserts `@xaxis` / `@yaxis` in a Solutus script without disturbing other lines. */
export function applyAxisToScript(
  script: string,
  axis: 'xaxis' | 'yaxis',
  draft: AxisFormatDraft,
): string {
  const line = buildAxisDirectiveLine(axis, draft)
  const existingRe = new RegExp(`^\\s*@${axis}[^\\n]*\\n?`, 'm')
  const stripped = script.replace(existingRe, '')
  if (!line) return stripped
  return stripped.length > 0 ? `${line}\n${stripped}` : line
}
