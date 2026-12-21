import { describe, expect, it } from 'vitest'
import type { BoardStyle, StylePalette } from '@incantly/board'
import { colorInputValue, opacityOf, styleSections, styleTitle, styleVisible, widthsFor } from './boardStyleModel'

// The SDK's palette (STYLE_PALETTE), copied so the test needs no board.
const PALETTE = {
  stroke: ['#1f2430', '#dc2626', '#2563eb', '#16a34a', '#f59e0b', '#7c3aed'],
  highlight: ['#ffd400', '#ff7aa8', '#5eead4', '#a3e635', '#93c5fd'],
  fill: ['none', '#fecaca', '#bfdbfe', '#bbf7d0', '#fde68a', '#ddd6fe'],
  fillStyles: ['solid', 'hatch', 'crosshatch'],
  widths: { pen: [1.5, 3, 6], highlighter: [12, 18, 28], shape: [2, 4, 8] },
  dashes: ['solid', 'dashed', 'dotted'],
  fonts: ['sans', 'serif', 'mono', 'hand'],
  nibs: ['pen', 'marker', 'pencil'],
} as unknown as StylePalette

const style = (over: Partial<BoardStyle>): BoardStyle => ({ target: 'pen', tool: 'pen', fields: [], values: {}, mixed: [], ...over })

const PEN = style({ target: 'pen', tool: 'pen', fields: ['color', 'size', 'pressure', 'opacity', 'nib'], values: { color: '#DC2626', size: 3, pressure: true, opacity: 0.5, nib: 'marker' } })
const RECT = style({ target: 'shape', tool: 'rect', fields: ['color', 'fill', 'fillStyle', 'size', 'opacity', 'dash', 'font'], values: { color: '#1f2430', fill: 'none', fillStyle: 'hatch', size: 4, opacity: 1, dash: 'dotted', font: 'serif' } })

describe('boardStyleModel', () => {
  it('shows the pen sections in order, with the chosen options', () => {
    const sections = styleSections(PEN, PALETTE)
    expect(sections.map((section) => section.label)).toEqual(['Stroke', 'Stroke width', 'Pressure', 'Opacity', 'Nib'])
    const stroke = sections[0]
    if (stroke.field !== 'color') throw new Error('stroke first')
    expect(stroke.swatches.filter((swatch) => swatch.chosen).map((swatch) => swatch.value)).toEqual(['#dc2626'])
    expect(stroke.custom).toBe(false)
    const width = sections[1]
    if (width.field !== 'size') throw new Error('width second')
    expect(width.options.map((option) => [option.value, option.label, option.chosen])).toEqual([[1.5, 'Thin', false], [3, 'Medium', true], [6, 'Thick', false]])
    expect(sections[3]).toMatchObject({ field: 'opacity', percent: 50 })
  })
  it('shows a shape its fill, fill style, line and font', () => {
    const sections = styleSections(RECT, PALETTE)
    expect(sections.map((section) => section.field)).toEqual(['color', 'fill', 'fillStyle', 'size', 'opacity', 'dash', 'font'])
    const fill = sections[1]
    if (fill.field !== 'fill') throw new Error('fill second')
    expect(fill.swatches[0]).toMatchObject({ value: 'none', label: 'No fill', chosen: true })
    expect(sections[2]).toMatchObject({ options: [{ value: 'solid', chosen: false }, { value: 'hatch', label: 'Hatch', chosen: true }, { value: 'crosshatch', label: 'Cross-hatch', chosen: false }] })
    expect(sections[3]).toMatchObject({ options: [{ value: 2 }, { value: 4, chosen: true }, { value: 8 }] })
  })
  it('uses the highlighter colours and widths for the highlighter', () => {
    const marker = style({ target: 'highlighter', tool: 'highlighter', fields: ['color', 'size', 'opacity'], values: { color: '#ffd400', size: 18, opacity: 0.4 } })
    const [stroke, width] = styleSections(marker, PALETTE)
    expect(stroke).toMatchObject({ swatches: PALETTE.highlight.map((value) => ({ value })) })
    expect(width).toMatchObject({ options: [{ value: 12 }, { value: 18, chosen: true }, { value: 28 }] })
  })
  it('marks a colour that is not in the palette as custom', () => {
    const [stroke] = styleSections(style({ ...PEN, values: { ...PEN.values, color: '#123456' } }), PALETTE)
    expect(stroke).toMatchObject({ current: '#123456', custom: true })
  })
  it('chooses nothing for mixed fields of a selection', () => {
    const selection = style({ target: 'selection', tool: 'select', fields: ['color', 'size', 'opacity'], values: { color: '#1f2430', size: 2, opacity: 1 }, mixed: ['color', 'opacity'] })
    const [stroke, width, opacity] = styleSections(selection, PALETTE)
    expect(stroke).toMatchObject({ current: null, custom: false })
    if (stroke.field === 'color') expect(stroke.swatches.some((swatch) => swatch.chosen)).toBe(false)
    expect(width).toMatchObject({ options: [{ value: 2, chosen: true }, { value: 4 }, { value: 8 }] })
    expect(opacity).toMatchObject({ percent: null })
  })
  it('picks the width list a selection is drawn with', () => {
    expect(widthsFor(style({ target: 'selection', fields: ['size'], values: { size: 18 } }), PALETTE)).toEqual([12, 18, 28])
    expect(widthsFor(style({ target: 'selection', fields: ['size', 'pressure'], values: { size: 5 } }), PALETTE)).toEqual([1.5, 3, 6])
    expect(widthsFor(style({ target: 'selection', fields: ['size'], values: { size: 5 } }), PALETTE)).toEqual([2, 4, 8])
  })
  it('hides the panel when there is nothing to style', () => {
    expect(styleVisible(null)).toBe(false)
    expect(styleVisible(style({ target: 'none', tool: 'hand' }))).toBe(false)
    expect(styleSections(style({ target: 'none', tool: 'hand' }), PALETTE)).toEqual([])
    expect(styleVisible(PEN)).toBe(true)
  })
  it('turns a slider value into a clamped opacity', () => {
    expect(opacityOf(55)).toBe(0.55)
    expect(opacityOf(140)).toBe(1)
    expect(opacityOf(-3)).toBe(0)
  })
  it('gives a colour input a #rrggbb value', () => {
    expect(colorInputValue('#ABCDEF', '#000000')).toBe('#abcdef')
    expect(colorInputValue('#abc', '#000000')).toBe('#aabbcc')
    expect(colorInputValue('red', '#1f2430')).toBe('#1f2430')
    expect(colorInputValue(null, '#1f2430')).toBe('#1f2430')
  })
  it('names what the panel styles', () => {
    expect(styleTitle(PEN)).toBe('Pen style')
    expect(styleTitle(RECT)).toBe('Shape style')
    expect(styleTitle(style({ target: 'selection' }))).toBe('Selection style')
  })
})
