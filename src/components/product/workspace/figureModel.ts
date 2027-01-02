import type { AppModeId, MountedApp } from '@incantly/sdk'

/**
 * Fits 2D data charts (`BarChart`, `Histogram`, `BoxPlot`, `DotPlot`, `ShadedBars`)
 * with independent X/Y scaling (`stretch = true`) so bars and distributions fill the
 * full canvas cleanly instead of being compressed by 1:1 geometric aspect locking.
 */
export function fitChartViewportIfNeeded(app: MountedApp): boolean {
  const graph = (app as unknown as {
    screen?: {
      graph?: {
        viewport?: {
          fit?: (b: { x0: number; x1: number; y0: number; y1: number }, marginPx?: number, stretch?: boolean) => void
        }
        paint?: () => void
        redraw?: () => void
      }
    }
  }).screen?.graph
  const fit = graph?.viewport?.fit
  if (typeof fit !== 'function') return false

  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  let hasChart = false

  const add = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  const toNums = (val: unknown): number[] => {
    if (Array.isArray(val)) return val.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
    if (ArrayBuffer.isView(val)) return Array.from(val as Float64Array).filter(Number.isFinite)
    return []
  }

  const figure = (app as unknown as {
    figure?: { objects?: () => Iterable<{ style?: { shown?: boolean }; cell?: { defined?: boolean; value?: unknown } }> }
  }).figure
  const objects = figure?.objects ? Array.from(figure.objects()) : []

  for (const obj of objects) {
    if (obj.style?.shown === false || obj.cell?.defined === false) continue
    const v = obj.cell?.value as { schema?: string; fields?: Record<string, unknown> } | undefined
    if (!v || !v.schema || !v.fields) continue
    const F = v.fields
    if (v.schema === 'BarChart' || v.schema === 'ShadedBars') {
      const xs = toNums(F.xs)
      const hs = toNums(F.heights)
      if (!xs.length || !hs.length) continue
      const w = typeof F.width === 'number' && Number.isFinite(F.width) ? F.width : 1
      hasChart = true
      add(Math.min(...xs) - w * 0.75, 0)
      add(Math.max(...xs) + w * 0.75, Math.max(0, ...hs) * 1.12)
    } else if (v.schema === 'Histogram') {
      const edges = toNums(F.edges)
      const hs = toNums(F.heights)
      if (edges.length < 2 || !hs.length) continue
      hasChart = true
      add(edges[0], 0)
      add(edges[edges.length - 1], Math.max(0, ...hs) * 1.12)
    } else if (v.schema === 'BoxPlot') {
      const min = F.min as number
      const max = F.max as number
      const y = (F.y as number) ?? 0
      const hh = (F.halfHeight as number) ?? 0.5
      if (Number.isFinite(min) && Number.isFinite(max)) {
        hasChart = true
        add(min, y - hh * 1.6)
        add(max, y + hh * 1.6)
      }
    } else if (v.schema === 'DotPlot') {
      const vals = toNums(F.values)
      if (!vals.length) continue
      hasChart = true
      add(Math.min(...vals) - 1, 0)
      add(Math.max(...vals) + 1, 2)
    }
  }

  if (!hasChart) {
    // Also stretch @view for probability density curves & regression plots (where X and Y have different units/scales)
    const hasStretchedView = objects.some((obj) => {
      if (obj.style?.shown === false || obj.cell?.defined === false) return false
      const v = obj.cell?.value as { schema?: string; kind?: string; spec?: unknown } | undefined
      if (!v) return false
      if (v.schema === 'Fit' || v.kind === 'region') return true
      return Boolean(v.spec && typeof v.spec === 'object' && 'pdf' in (v.spec as Record<string, unknown>))
    })
    if (hasStretchedView) {
      const view = (app as unknown as { view?: { get?: () => { x0: number; x1: number; y0: number; y1: number } } }).view?.get?.()
      if (view && Number.isFinite(view.x0) && Number.isFinite(view.x1) && view.x0 < view.x1 && view.y0 < view.y1) {
        const box = { x0: view.x0, x1: view.x1, y0: view.y0, y1: view.y1 }
        const applyFit = () => {
          if (app.destroyed) return
          fit.call(graph!.viewport, box, 24, true)
          graph?.redraw?.()
          graph?.paint?.()
        }
        applyFit()
        if (typeof window !== 'undefined') {
          window.requestAnimationFrame(applyFit)
          window.setTimeout(applyFit, 80)
        }
        return true
      }
    }
    return false
  }
  if (!(x0 < x1) || !(y0 < y1)) return false
  const box = { x0, x1, y0, y1 }
  const applyFit = () => {
    if (app.destroyed) return
    fit.call(graph!.viewport, box, 44, true)
    graph?.redraw?.()
    graph?.paint?.()
  }
  applyFit()
  if (typeof window !== 'undefined') {
    window.requestAnimationFrame(applyFit)
    window.setTimeout(applyFit, 80)
  }
  return true
}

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
  { id: 'classic', label: 'Data & Stats' },
  { id: 'probability', label: 'Probability' },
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

export const MAX_SHEET_ROWS = 200
export const MAX_SHEET_COLS = 26
export const MAX_SHEET_CELLS = 2000
export const MAX_SHEET_CELL_CHARS = 120

export interface SheetCell {
  readonly ref: string
  readonly col: string
  readonly row: number
  readonly raw: string
  readonly isNumeric: boolean
}

export interface ParsedFigureSheet {
  readonly columns: readonly string[]
  readonly rows: readonly number[]
  readonly cells: Readonly<Record<string, SheetCell>>
  readonly isSheetNative: boolean
  readonly truncated?: boolean
}

const SHEET_CELL_RE = /^\s*([A-Z]{1,2})(\d{1,3})\s*=\s*(.+?)\s*$/
const LIST_VAR_RE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\[([^\]]+)\]\s*$/

/** Extracts `@sheet` cell definitions (e.g. `A1 = "Jan"`, `B1 = 42`) or top-level data lists from a Solutus script, capped to safe inline limits. */
export function parseSheetFromScript(script: string): ParsedFigureSheet | null {
  const cells: Record<string, SheetCell> = {}
  const colSet = new Set<string>()
  const rowSet = new Set<number>()
  let cellCount = 0
  let truncated = false

  for (const line of script.split('\n')) {
    const clean = line.replace(/#.*$/, '').trim()
    if (!clean || clean.startsWith('@')) continue
    const match = SHEET_CELL_RE.exec(clean)
    if (!match) continue
    const col = match[1]
    const row = Number(match[2])
    if (row > MAX_SHEET_ROWS || colSet.size >= MAX_SHEET_COLS && !colSet.has(col) || cellCount >= MAX_SHEET_CELLS) {
      truncated = true
      continue
    }
    const ref = `${col}${row}`
    const rawExpr = match[3].replace(/\s+with\b.*$/i, '').trim()
    const unquoted = rawExpr.replace(/^"(.*)"$/, '$1').slice(0, MAX_SHEET_CELL_CHARS)
    const isNumeric = /^-?\d+(?:\.\d+)?$/.test(unquoted)
    cells[ref] = { ref, col, row, raw: unquoted, isNumeric }
    colSet.add(col)
    rowSet.add(row)
    cellCount += 1
  }

  if (Object.keys(cells).length > 0) {
    const columns = [...colSet].sort((a, b) => a.length - b.length || a.localeCompare(b))
    const rows = [...rowSet].sort((a, b) => a - b)
    return { columns, rows, cells, isSheetNative: true, ...(truncated ? { truncated } : {}) }
  }

  // Fallback: detect named data lists (e.g. `labels = ["A", "B"]`, `vals = [10, 20]`) for read-only Table/CSV view
  const listCols: Array<{ name: string; items: string[] }> = []
  for (const line of script.split('\n')) {
    const clean = line.replace(/#.*$/, '').trim()
    const match = LIST_VAR_RE.exec(clean)
    if (!match) continue
    if (listCols.length >= MAX_SHEET_COLS) {
      truncated = true
      break
    }
    const allItems = match[2]
      .split(',')
      .map((s) => s.trim().replace(/^"(.*)"$/, '$1').slice(0, MAX_SHEET_CELL_CHARS))
      .filter(Boolean)
    if (allItems.length > MAX_SHEET_ROWS) truncated = true
    const items = allItems.slice(0, MAX_SHEET_ROWS)
    if (items.length >= 2) {
      listCols.push({ name: match[1], items })
    }
  }
  if (listCols.length === 0) return null

  const maxRows = Math.min(MAX_SHEET_ROWS, Math.max(...listCols.map((c) => c.items.length)))
  const columns = listCols.map((c) => c.name)
  const rows = Array.from({ length: maxRows }, (_, i) => i + 1)
  for (const col of listCols) {
    col.items.forEach((val, idx) => {
      const ref = `${col.name}:${idx + 1}`
      cells[ref] = { ref, col: col.name, row: idx + 1, raw: val, isNumeric: /^-?\d+(?:\.\d+)?$/.test(val) }
    })
  }
  return { columns, rows, cells, isSheetNative: false, ...(truncated ? { truncated } : {}) }
}

/** Updates one `@sheet` cell assignment (e.g. `B2`) inside a Solutus script while preserving everything else. */
export function updateSheetCellInScript(script: string, cellRef: string, nextValue: string): string {
  const trimmed = nextValue.trim().slice(0, MAX_SHEET_CELL_CHARS)
  const formatted = /^-?\d+(?:\.\d+)?$/.test(trimmed)
    ? trimmed
    : `"${trimmed.replace(/"/g, "'")}"`
  const re = new RegExp(`^(\\s*${cellRef}\\s*=\\s*)(.+?)(\\s*(?:#.*)?)$`, 'm')
  if (re.test(script)) {
    return script.replace(re, `$1${formatted}$3`)
  }
  return `${script.trimEnd()}\n${cellRef} = ${formatted}`
}

/** Serializes a parsed figure sheet/table into RFC-4180 CSV text. */
export function sheetToCsv(sheet: ParsedFigureSheet): string {
  const escape = (val: string) =>
    /[",\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val
  const header = sheet.columns.map(escape).join(',')
  const body = sheet.rows.map((r) =>
    sheet.columns
      .map((col) => {
        const key = sheet.isSheetNative ? `${col}${r}` : `${col}:${r}`
        return escape(sheet.cells[key]?.raw ?? '')
      })
      .join(','),
  )
  return [header, ...body].join('\n')
}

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
