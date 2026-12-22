/**
 * The board toolbar's dock as plain data: open, shrinking into its box, or folded into the box; where the box sits over
 * the board (kept as fractions of the free space so a resize keeps it inside); snapping to an edge or corner on release;
 * arrow-key steps; where the toolbar opens next to the box; and the saved copy. No DOM import, so it is unit-tested.
 */

export type DockPhase = 'open' | 'closing' | 'closed'
export type DockEvent = 'COLLAPSE' | 'SETTLE' | 'EXPAND'
export type DockOrientation = 'horizontal' | 'vertical'
/** Where the box sits: 0 is the left (top) edge of the free space, 1 the right (bottom). */
export type DockSpot = { fx: number; fy: number }
/** `spot` is null until the toolbar is first folded: until then it sits at the top, centred. */
export type DockState = { phase: DockPhase; spot: DockSpot | null }

export type Size = { width: number; height: number }
export type Point = { x: number; y: number }

export const DOCK_INITIAL: DockState = { phase: 'open', spot: null }
/** Default folded resting spot: bottom centre of the board. */
export const DOCK_DEFAULT_SPOT: DockSpot = { fx: 0.5, fy: 1 }
/** The box's side in px. */
export const BOX_SIZE = 48
/** The box and the floating toolbar keep this far from the board's edges. */
export const DOCK_MARGIN = 8
/** Within this many px of two edges, a release snaps into the corner. */
export const CORNER_SNAP = 96
/** One arrow-key step. */
export const KEY_STEP = 24
/** A press that moves less than this is a click, not a drag. */
export const DRAG_SLOP = 4
/** The grow animation. */
export const DOCK_MS = 200
/** The fold: starts immediately on click, glides slowly, accelerates into the hit, then rotates. */
export const FOLD_MS = 750

/** Leaning against the left or right wall opens vertically; top, bottom, and default open horizontally. */
export function orientationFor(spot: DockSpot | null): DockOrientation {
  if (!spot) return 'horizontal'
  return spot.fx <= 0.05 || spot.fx >= 0.95 ? 'vertical' : 'horizontal'
}

/** Which side of a horizontal bar the fold starts from: the side away from the box. */
export function foldFrom(boxCenterX: number, barWidth: number): 'left' | 'right' {
  return boxCenterX >= barWidth / 2 ? 'left' : 'right'
}

/** Which end of a vertical bar the fold starts from: the end away from the box. */
export function foldVerticalFrom(boxCenterY: number, barHeight: number): 'top' | 'bottom' {
  return boxCenterY >= barHeight / 2 ? 'top' : 'bottom'
}

const DOCK_MACHINE: Record<DockPhase, Partial<Record<DockEvent, DockPhase>>> = {
  open: { COLLAPSE: 'closing' },
  closing: { SETTLE: 'closed', EXPAND: 'open' },
  closed: { EXPAND: 'open' },
}

/** The one way the phase changes. */
export function transition(phase: DockPhase, event: DockEvent): DockPhase {
  return DOCK_MACHINE[phase][event] ?? phase
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const span = (area: number) => Math.max(0, area - BOX_SIZE - DOCK_MARGIN * 2)

/** The box's top-left in px inside an area of `area` size. */
export function spotToPoint(spot: DockSpot, area: Size): Point {
  return { x: DOCK_MARGIN + clamp01(spot.fx) * span(area.width), y: DOCK_MARGIN + clamp01(spot.fy) * span(area.height) }
}

/** A top-left in px as a spot, clamped inside the area. */
export function pointToSpot(point: Point, area: Size): DockSpot {
  const sx = span(area.width)
  const sy = span(area.height)
  return { fx: sx ? clamp01((point.x - DOCK_MARGIN) / sx) : 0, fy: sy ? clamp01((point.y - DOCK_MARGIN) / sy) : 0 }
}

/** On release: snaps strictly to the centre of the nearest edge (top, bottom, left, or right). */
export function snapSpot(spot: DockSpot, area: Size): DockSpot {
  const p = spotToPoint(spot, area)
  const sx = span(area.width)
  const sy = span(area.height)
  const fromLeft = p.x - DOCK_MARGIN
  const fromRight = sx - fromLeft
  const fromTop = p.y - DOCK_MARGIN
  const fromBottom = sy - fromTop
  const nearX = Math.min(fromLeft, fromRight)
  const nearY = Math.min(fromTop, fromBottom)
  if (nearX < nearY) {
    return { fx: fromLeft <= fromRight ? 0 : 1, fy: 0.5 }
  }
  return { fx: 0.5, fy: fromTop <= fromBottom ? 0 : 1 }
}

const STEPS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }

/** An arrow key moves the box one step (no snap); any other key gives null. */
export function stepSpot(spot: DockSpot, key: string, area: Size): DockSpot | null {
  const step = STEPS[key]
  if (!step) return null
  const p = spotToPoint(spot, area)
  return pointToSpot({ x: p.x + step.x * KEY_STEP, y: p.y + step.y * KEY_STEP }, area)
}

/**
 * Where the toolbar opens from the box: centred along the docked edge (horizontally at top/bottom
 * centre, vertically at left/right centre) and clamped inside the board. `origin` is the box's
 * centre inside the toolbar, for the grow and shrink animation.
 */
export function placeToolbar(spot: DockSpot, bar: Size, area: Size): { left: number; top: number; origin: Point } {
  const box = spotToPoint(spot, area)
  const vertical = orientationFor(spot) === 'vertical'
  const wantLeft = vertical
    ? (box.x + BOX_SIZE / 2 > area.width / 2 ? area.width - bar.width - DOCK_MARGIN : DOCK_MARGIN)
    : box.x + BOX_SIZE / 2 - bar.width / 2
  const wantTop = vertical
    ? box.y + BOX_SIZE / 2 - bar.height / 2
    : (box.y + BOX_SIZE / 2 > area.height / 2 ? area.height - bar.height - DOCK_MARGIN : DOCK_MARGIN)
  const left = Math.max(DOCK_MARGIN, Math.min(wantLeft, area.width - bar.width - DOCK_MARGIN))
  const top = Math.max(DOCK_MARGIN, Math.min(wantTop, area.height - bar.height - DOCK_MARGIN))
  return { left, top, origin: { x: box.x + BOX_SIZE / 2 - left, y: box.y + BOX_SIZE / 2 - top } }
}

/** The saved copy, per board kind. */
export const dockKey = (kind: string) => `incantly.board.dock.${kind}`

export function serializeDock(state: DockState): string {
  return JSON.stringify({ collapsed: state.phase !== 'open', spot: state.spot })
}

/** A saved copy, or the default for anything missing or wrong. A box shrinking at save time is folded. */
export function parseDock(raw: string | null): DockState {
  if (!raw) return DOCK_INITIAL
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return DOCK_INITIAL
    const { collapsed, spot } = value as { collapsed?: unknown; spot?: unknown }
    const fx = (spot as { fx?: unknown } | null)?.fx
    const fy = (spot as { fy?: unknown } | null)?.fy
    const valid = typeof fx === 'number' && typeof fy === 'number' && Number.isFinite(fx) && Number.isFinite(fy)
    const saved = valid ? { fx: clamp01(fx), fy: clamp01(fy) } : null
    // A folded toolbar needs a place for its box.
    return { phase: collapsed === true && saved ? 'closed' : 'open', spot: saved }
  } catch {
    return DOCK_INITIAL
  }
}
