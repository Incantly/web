/**
 * The board's style popover as plain data: what a click on a toolbar tool does to the chosen tool and the popover, and
 * where the popover sits under its button (kept in the window, flipped above when there is no room below, a bottom sheet
 * on phones). No SDK or DOM import, so it is unit-tested without either.
 */

/** What the popover hangs under: a tool's id, or the selection's style button. */
export const SELECTION_ANCHOR = 'selection'

/** Style targets that belong to a tool itself (ink, eraser and new shapes); the selection's belongs to the style button. */
export const TOOL_STYLE_TARGETS: ReadonlySet<string> = new Set(['pen', 'highlighter', 'shape', 'eraser'])

/**
 * A click on tool `clicked`: another tool is picked (the popover closes); the chosen tool again toggles its popover
 * when it has a style, and does nothing otherwise.
 */
export function toolClick(active: string, clicked: string, open: string | null, styled: boolean): { pick: boolean; open: string | null } {
  if (clicked !== active) return { pick: true, open: null }
  if (!styled) return { pick: false, open: null }
  return { pick: false, open: open === clicked ? null : clicked }
}

/**
 * The popover that is really open: its anchor must still be the chosen tool (a key may have switched tools), or the
 * selection button while something is selected.
 */
export function openAnchor(anchor: string | null, tool: string, target: string): string | null {
  if (anchor === null) return null
  if (anchor === SELECTION_ANCHOR) return target === 'selection' ? anchor : null
  return anchor === tool && TOOL_STYLE_TARGETS.has(target) ? anchor : null
}

export type Rect = { left: number; top: number; width: number; height: number }
export type Placement =
  | { sheet: true }
  | { sheet: false; left: number; top: number; side: 'below' | 'above'; arrowX: number }
  | { sheet: false; left: number; top: number; side: 'right' | 'left'; arrowY: number }

/** Under this window width the popover is a bottom sheet. */
export const SHEET_BELOW = 640
const GAP = 10
const MARGIN = 8
const ARROW_INSET = 16

/**
 * Where the popover goes:
 * - Horizontal toolbar: centred under `anchor`, shifted to stay `MARGIN` inside the window, flipped above when needed.
 * - Vertical toolbar: beside `anchor` (to the right when docked left, to the left when docked right), centred vertically.
 */
export function placePopover(
  anchor: Rect,
  size: { width: number; height: number },
  view: { width: number; height: number },
  orientation: 'horizontal' | 'vertical' = 'horizontal',
): Placement {
  if (view.width < SHEET_BELOW) return { sheet: true }
  if (orientation === 'vertical') {
    const rightEdge = anchor.left + anchor.width + GAP
    const roomRight = view.width - rightEdge - MARGIN
    const roomLeft = anchor.left - GAP - MARGIN
    const side: 'right' | 'left' = roomRight >= size.width || roomRight >= roomLeft ? 'right' : 'left'
    const maxLeft = Math.max(MARGIN, view.width - size.width - MARGIN)
    const left =
      side === 'right'
        ? Math.min(maxLeft, rightEdge)
        : Math.max(MARGIN, anchor.left - GAP - size.width)
    const centreY = anchor.top + anchor.height / 2
    const maxTop = Math.max(MARGIN, view.height - size.height - MARGIN)
    const top = Math.min(maxTop, Math.max(MARGIN, centreY - size.height / 2))
    const arrowY = Math.min(size.height - ARROW_INSET, Math.max(ARROW_INSET, centreY - top))
    return { sheet: false, left, top, side, arrowY }
  }
  const centre = anchor.left + anchor.width / 2
  const maxLeft = Math.max(MARGIN, view.width - size.width - MARGIN)
  const left = Math.min(maxLeft, Math.max(MARGIN, centre - size.width / 2))
  const below = anchor.top + anchor.height + GAP
  const roomBelow = view.height - below - MARGIN
  const roomAbove = anchor.top - GAP - MARGIN
  const side = size.height > roomBelow && roomAbove > roomBelow ? 'above' : 'below'
  const top = side === 'below' ? below : Math.max(MARGIN, anchor.top - GAP - size.height)
  const arrowX = Math.min(size.width - ARROW_INSET, Math.max(ARROW_INSET, centre - left))
  return { sheet: false, left, top, side, arrowX }
}
