/**
 * The board's style panel as plain data: which sections show for the chosen tool or the selection, the choices in each,
 * and which one is chosen. Built from the SDK's `board.style()` and `board.palette` (types only), so it is unit-tested
 * without a board.
 */
import type { BoardStyle, StyleField, StylePalette, StyleValues } from '@incantly/board'

export type Choice<V> = { value: V; label: string; chosen: boolean }

export type StyleSection =
  | { field: 'color'; label: string; swatches: Choice<string>[]; current: string | null; custom: boolean }
  | { field: 'fill'; label: string; swatches: Choice<string>[] }
  | { field: 'fillStyle'; label: string; options: Choice<StyleValues['fillStyle']>[] }
  | { field: 'size'; label: string; options: Choice<number>[] }
  | { field: 'pressure'; label: string; options: Choice<boolean>[] }
  | { field: 'opacity'; label: string; percent: number | null }
  | { field: 'dash'; label: string; options: Choice<StyleValues['dash']>[] }
  | { field: 'font'; label: string; options: Choice<StyleValues['font']>[] }
  | { field: 'nib'; label: string; options: Choice<StyleValues['nib']>[] }
  | { field: 'eraserMode'; label: string; options: Choice<'whole' | 'partial'>[] }
  | { field: 'eraserSize'; label: string; radius: number }

const FILL_STYLE_LABELS: Record<StyleValues['fillStyle'], string> = { solid: 'Solid', hatch: 'Hatch', crosshatch: 'Cross-hatch' }
const DASH_LABELS: Record<StyleValues['dash'], string> = { solid: 'Solid', dashed: 'Dashed', dotted: 'Dotted' }
const FONT_LABELS: Record<StyleValues['font'], string> = { sans: 'Sans', serif: 'Serif', mono: 'Mono', hand: 'Hand' }
const NIB_LABELS: Record<StyleValues['nib'], string> = { pen: 'Pen', marker: 'Marker', pencil: 'Pencil' }
const WIDTH_LABELS = ['Thin', 'Medium', 'Thick']

/** Colours compared without case, so `#1F2430` and `#1f2430` are one swatch. */
const sameColor = (a: string | undefined, b: string) => a !== undefined && a.toLowerCase() === b.toLowerCase()

/** A colour's name for a screen reader: the swatch's hex, or "No fill". */
export const colorLabel = (color: string) => (color === 'none' ? 'No fill' : color.toUpperCase())

/**
 * The widths that fit the style: the pen's, the highlighter's, or the shapes'. A selection takes the list that holds its
 * width, then the pen's when it has pen-only fields, else the shapes'.
 */
export function widthsFor(style: BoardStyle, palette: StylePalette): readonly number[] {
  if (style.target === 'pen') return palette.widths.pen
  if (style.target === 'highlighter') return palette.widths.highlighter
  if (style.target === 'shape') return palette.widths.shape
  const size = style.values.size
  const lists = [palette.widths.pen, palette.widths.highlighter, palette.widths.shape]
  const holding = size === undefined ? undefined : lists.find((list) => list.includes(size))
  if (holding) return holding
  return style.fields.includes('pressure') || style.fields.includes('nib') ? palette.widths.pen : palette.widths.shape
}

/** The panel shows only when the tool or selection has a style to change. */
export const styleVisible = (style: BoardStyle | null): style is BoardStyle => !!style && style.target !== 'none' && style.fields.length > 0

/** The panel's sections, in field order; a `mixed` field has nothing chosen. */
export function styleSections(style: BoardStyle, palette: StylePalette): StyleSection[] {
  if (!styleVisible(style)) return []
  const mixed = new Set<StyleField>(style.mixed)
  const values = style.values
  const value = <F extends StyleField>(field: F): StyleValues[F] | undefined => (mixed.has(field) ? undefined : values[field])
  const pick = <V>(field: StyleField, options: readonly V[], label: (option: V, at: number) => string): Choice<V>[] =>
    options.map((option, at) => ({ value: option, label: label(option, at), chosen: !mixed.has(field) && values[field] === option }))
  const sections: StyleSection[] = []
  for (const field of style.fields) {
    switch (field) {
      case 'color': {
        const current = value('color') ?? null
        const list = style.target === 'highlighter' ? palette.highlight : palette.stroke
        const swatches = list.map((color) => ({ value: color, label: colorLabel(color), chosen: sameColor(current ?? undefined, color) }))
        sections.push({ field, label: 'Stroke', swatches, current, custom: current !== null && !swatches.some((swatch) => swatch.chosen) })
        break
      }
      case 'fill': {
        const current = value('fill')
        sections.push({ field, label: 'Fill colour', swatches: palette.fill.map((color) => ({ value: color, label: colorLabel(color), chosen: sameColor(current, color) })) })
        break
      }
      case 'fillStyle': sections.push({ field, label: 'Fill', options: pick(field, palette.fillStyles, (option) => FILL_STYLE_LABELS[option]) }); break
      case 'size': sections.push({ field, label: 'Stroke width', options: pick(field, widthsFor(style, palette), (_, at) => WIDTH_LABELS[at] ?? `Width ${at + 1}`) }); break
      case 'pressure': sections.push({ field, label: 'Pressure', options: pick(field, [false, true], (option) => (option ? 'On' : 'Off')) }); break
      case 'opacity': {
        const opacity = value('opacity')
        sections.push({ field, label: 'Opacity', percent: opacity === undefined ? null : Math.round(opacity * 100) })
        break
      }
      case 'dash': sections.push({ field, label: 'Line', options: pick(field, palette.dashes, (option) => DASH_LABELS[option]) }); break
      case 'font': sections.push({ field, label: 'Font', options: pick(field, palette.fonts, (option) => FONT_LABELS[option]) }); break
      case 'nib': sections.push({ field, label: 'Nib', options: pick(field, palette.nibs, (option) => NIB_LABELS[option]) }); break
    }
  }
  return sections
}

/** A slider's 0–100 as the board's 0–1 opacity, clamped. */
export const opacityOf = (percent: number) => Math.min(1, Math.max(0, Math.round(percent) / 100))

/** A colour input takes `#rrggbb` only: the current colour when it is one (a short `#rgb` is spread out), else `fallback`. */
export function colorInputValue(current: string | null, fallback: string): string {
  const text = current?.trim().toLowerCase() ?? ''
  if (/^#[0-9a-f]{6}$/.test(text)) return text
  if (/^#[0-9a-f]{3}$/.test(text)) return `#${[...text.slice(1)].map((digit) => digit + digit).join('')}`
  return fallback
}

/** The eraser tool's options: Whole stroke vs Partial mode, plus radius (4–40px). */
export function eraserStyleSections(mode: 'whole' | 'partial', radius: number): StyleSection[] {
  return [
    {
      field: 'eraserMode',
      label: 'Eraser mode',
      options: [
        { value: 'whole', label: 'Whole stroke', chosen: mode === 'whole' },
        { value: 'partial', label: 'Partial', chosen: mode === 'partial' },
      ],
    },
    {
      field: 'eraserSize',
      label: 'Eraser size',
      radius: Math.min(40, Math.max(4, Math.round(radius))),
    },
  ]
}

/** What the collapsed panel button says: the tool or the selection it styles. */
export function styleTitle(style: BoardStyle): string {
  if (style.target === 'selection') return 'Selection style'
  if (style.target === 'pen') return 'Pen style'
  if (style.target === 'highlighter') return 'Highlighter style'
  return 'Shape style'
}
