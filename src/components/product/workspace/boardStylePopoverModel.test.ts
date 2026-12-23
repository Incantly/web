import { describe, expect, it } from 'vitest'
import { openAnchor, placePopover, SELECTION_ANCHOR, toolClick } from './boardStylePopoverModel'

describe('toolClick', () => {
  it('picks another tool and closes the popover', () => {
    expect(toolClick('pen', 'rect', 'pen', true)).toEqual({ pick: true, open: null })
  })
  it('toggles the popover on the chosen tool when it has a style', () => {
    expect(toolClick('pen', 'pen', null, true)).toEqual({ pick: false, open: 'pen' })
    expect(toolClick('pen', 'pen', 'pen', true)).toEqual({ pick: false, open: null })
  })
  it('does nothing on the chosen tool without a style', () => {
    expect(toolClick('hand', 'hand', null, false)).toEqual({ pick: false, open: null })
  })
})

describe('openAnchor', () => {
  it('keeps a tool popover only while that tool is chosen and styled', () => {
    expect(openAnchor('pen', 'pen', 'pen')).toBe('pen')
    expect(openAnchor('pen', 'rect', 'shape')).toBeNull()
    expect(openAnchor('select', 'select', 'none')).toBeNull()
    expect(openAnchor(null, 'pen', 'pen')).toBeNull()
  })
  it('keeps the selection popover only while something is selected', () => {
    expect(openAnchor(SELECTION_ANCHOR, 'select', 'selection')).toBe(SELECTION_ANCHOR)
    expect(openAnchor(SELECTION_ANCHOR, 'select', 'none')).toBeNull()
  })
})

describe('placePopover', () => {
  const view = { width: 1200, height: 800 }
  const size = { width: 200, height: 300 }
  it('is a bottom sheet on phones', () => {
    expect(placePopover({ left: 10, top: 10, width: 44, height: 44 }, size, { width: 375, height: 700 })).toEqual({ sheet: true })
  })
  it('centres under the anchor with the caret on its centre', () => {
    expect(placePopover({ left: 500, top: 20, width: 44, height: 44 }, size, view)).toEqual({ sheet: false, left: 422, top: 74, side: 'below', arrowX: 100 })
  })
  it('shifts inside the window and moves the caret to the anchor', () => {
    const left = placePopover({ left: 0, top: 20, width: 44, height: 44 }, size, view)
    expect(left).toMatchObject({ left: 8, arrowX: 16 })
    const right = placePopover({ left: 1156, top: 20, width: 44, height: 44 }, size, view)
    expect(right).toMatchObject({ left: 992, arrowX: 184 })
  })
  it('flips above when there is no room below', () => {
    expect(placePopover({ left: 500, top: 700, width: 44, height: 44 }, size, view)).toMatchObject({ side: 'above', top: 390 })
  })
  it('opens to the right when vertical toolbar is on the left edge', () => {
    expect(placePopover({ left: 12, top: 300, width: 44, height: 44 }, size, view, 'vertical')).toEqual({
      sheet: false,
      left: 66,
      top: 172,
      side: 'right',
      arrowY: 150,
    })
  })
  it('opens to the left when vertical toolbar is on the right edge', () => {
    expect(placePopover({ left: 1144, top: 300, width: 44, height: 44 }, size, view, 'vertical')).toEqual({
      sheet: false,
      left: 934,
      top: 172,
      side: 'left',
      arrowY: 150,
    })
  })
})
