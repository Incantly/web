'use client'

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import { BOX_SIZE, DOCK_DEFAULT_SPOT, DRAG_SLOP, FOLD_MS, foldFrom, foldVerticalFrom, dockKey, orientationFor, parseDock, placeToolbar, pointToSpot, serializeDock, snapSpot, spotToPoint, stepSpot, transition, type DockEvent, type DockOrientation, type DockSpot, type DockState, type Point, type Size } from '@/components/product/workspace/boardDockModel'

/** Where the toolbar is drawn: `top` is the usual row at the top, centred; `at` is a place over the board, from the box. */
export type ToolbarPlace =
  | { kind: 'top' }
  | { kind: 'at'; left: number; top: number; origin: Point; width?: number; height?: number; right?: number; bottom?: number }

export type BoardDock = {
  phase: DockState['phase']
  /** False for the single pre-layout tick when a docked spot hasn't been measured yet (prevents center flash). */
  ready: boolean
  /** Vertical when leaning on the left or right wall; horizontal along top/bottom or default. */
  orientation: DockOrientation
  /** Where the toolbar goes while it is open or shrinking. */
  place: ToolbarPlace
  /** The toolbar's animation: growing out of the box, shrinking into it, or none. */
  motion: 'grow' | 'shrink' | null
  /** Which side or end the fold starts from. */
  foldSide: 'left' | 'right' | 'top' | 'bottom'
  /** The box's top-left over the board while folded; null while the toolbar is open. */
  box: Point | null
  /** True while the box is being dragged (no easing then). */
  dragging: boolean
  /** The collapse button: folds the toolbar into the box. `fromKey`: focus goes to the box. */
  collapse: (fromKey: boolean) => void
  /** Esc on the open toolbar folds it (not while one of its menus has the key). */
  onToolbarKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  boxHandlers: {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void
    onPointerCancel: () => void
    onClick: (event: MouseEvent<HTMLButtonElement>) => void
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void
  }
}

/** The next state: the phase through the machine, the spot as given. */
const step = (state: DockState, event: DockEvent, spot = state.spot): DockState => ({ phase: transition(state.phase, event), spot })
const read = (kind: string): DockState => { try { return parseDock(window.localStorage.getItem(dockKey(kind))) } catch { return parseDock(null) } }
const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const sizeOf = (element: HTMLElement | null): Size => ({ width: element?.clientWidth ?? 0, height: element?.clientHeight ?? 0 })

/**
 * The board toolbar's dock: the collapse button folds the toolbar into a small box over the board; the box drags
 * anywhere (it snaps to an edge or corner on release and stays inside), and a click opens the toolbar next to it. The
 * place and the folded state are kept per board kind on this device. `layer` covers the board; `bar` is the toolbar and
 * `boxButton` the box. One element's state, so no provider.
 */
export function useBoardDock(kind: string, layer: RefObject<HTMLElement | null>, bar: RefObject<HTMLElement | null>, boxButton: RefObject<HTMLElement | null>): BoardDock {
  const [dock, setDock] = useState<DockState>(() => read(kind))
  const [area, setArea] = useState<Size>({ width: 0, height: 0 })
  const [barSize, setBarSize] = useState<Size>({ width: 0, height: 0 })
  const [motion, setMotion] = useState<'grow' | 'shrink' | null>(null)
  // The side or end the fold starts from: away from the box.
  const [foldSide, setFoldSide] = useState<'left' | 'right' | 'top' | 'bottom'>('left')
  // The toolbar's place while it shrinks, fixed when the collapse starts.
  const [frozen, setFrozen] = useState<ToolbarPlace | null>(null)
  const [dragAt, setDragAt] = useState<Point | null>(null)
  const drag = useRef<{ id: number; start: Point; from: Point; moved: boolean } | null>(null)
  const dragged = useRef(false)
  const timer = useRef<number | undefined>(undefined)

  // The board's free space and the toolbar's size, measured before paint so docked bars never flash at top-center.
  useLayoutEffect(() => {
    const element = layer.current
    if (!element) return
    const measure = () => setArea(sizeOf(element))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(element)
    return () => watch.disconnect()
  }, [layer])
  // The toolbar is a new element when it moves between the top row and a place over the board.
  const placed = dock.spot !== null
  useLayoutEffect(() => {
    const element = bar.current
    if (!element || dock.phase === 'closed') return
    const measure = () => setBarSize({ width: element.offsetWidth, height: element.offsetHeight })
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(element)
    return () => watch.disconnect()
  }, [bar, dock.phase, placed])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const apply = (next: DockState) => {
    setDock(next)
    try { window.localStorage.setItem(dockKey(kind), serializeDock(next)) } catch { /* not remembered on this device */ }
  }

  const orientation = orientationFor(dock.spot)
  const fallbackSize: Size =
    orientation === 'vertical'
      ? { width: 52, height: Math.min(Math.max(48, area.height - 16), 540) }
      : { width: Math.min(Math.max(48, area.width - 16), 560), height: 52 }
  const measuredMatches =
    barSize.width > 0 &&
    barSize.height > 0 &&
    (orientation === 'vertical' ? barSize.height >= barSize.width : barSize.width >= barSize.height)

  const place: ToolbarPlace = dock.phase === 'closing' && frozen ? frozen
    : dock.spot && area.width > 0 ? { kind: 'at', ...placeToolbar(dock.spot, measuredMatches ? barSize : fallbackSize, area) }
    : { kind: 'top' }

  const collapse = (fromKey: boolean) => {
    const surface = layer.current
    const toolbar = bar.current
    if (dock.phase !== 'open' || !surface || !toolbar) return
    const box = surface.getBoundingClientRect()
    const rect = toolbar.getBoundingClientRect()
    const size = sizeOf(surface)
    // First fold always docks cleanly to the bottom centre; subsequent folds return to the current edge centre.
    const spot = dock.spot ?? DOCK_DEFAULT_SPOT
    const at = spotToPoint(spot, size)
    const left = rect.left - box.left
    const top = rect.top - box.top
    setFrozen({
      kind: 'at',
      left,
      top,
      right: Math.max(0, size.width - (left + rect.width)),
      bottom: Math.max(0, size.height - (top + rect.height)),
      width: rect.width,
      height: rect.height,
      origin: { x: at.x + BOX_SIZE / 2 - left, y: at.y + BOX_SIZE / 2 - top },
    })
    setFoldSide(
      orientation === 'vertical'
        ? foldVerticalFrom(at.y + BOX_SIZE / 2 - top, rect.height)
        : foldFrom(at.x + BOX_SIZE / 2 - left, rect.width),
    )
    const settle = () => {
      setMotion(null)
      setDock((current) => {
        const next = step(current, 'SETTLE')
        try { window.localStorage.setItem(dockKey(kind), serializeDock(next)) } catch { /* not remembered */ }
        return next
      })
      if (fromKey) window.requestAnimationFrame(() => boxButton.current?.focus())
    }
    window.clearTimeout(timer.current)
    if (reducedMotion()) { apply(step(step(dock, 'COLLAPSE', spot), 'SETTLE')); setMotion(null); if (fromKey) window.requestAnimationFrame(() => boxButton.current?.focus()); return }
    apply(step(dock, 'COLLAPSE', spot))
    setMotion('shrink')
    timer.current = window.setTimeout(settle, FOLD_MS)
  }

  const expand = (fromKey: boolean) => {
    if (dock.phase === 'open') return
    window.clearTimeout(timer.current)
    apply(step(dock, 'EXPAND'))
    setMotion(reducedMotion() ? null : 'grow')
    if (fromKey) window.requestAnimationFrame(() => bar.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus())
  }

  const onToolbarKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    if ((event.target as HTMLElement).closest('[role="menu"], [role="dialog"]')) return
    event.preventDefault()
    collapse(true)
  }

  const moveTo = (spot: DockSpot) => apply({ ...dock, spot })

  const boxHandlers = {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || !dock.spot) return
      event.stopPropagation()
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, from: spotToPoint(dock.spot, area), moved: false }
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const current = drag.current
      if (!current || current.id !== event.pointerId) return
      const dx = event.clientX - current.start.x
      const dy = event.clientY - current.start.y
      if (!current.moved && Math.hypot(dx, dy) < DRAG_SLOP) return
      current.moved = true
      setDragAt(spotToPoint(pointToSpot({ x: current.from.x + dx, y: current.from.y + dy }, area), area))
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const current = drag.current
      if (!current || current.id !== event.pointerId) return
      drag.current = null
      if (!current.moved) return
      dragged.current = true
      const at = { x: current.from.x + event.clientX - current.start.x, y: current.from.y + event.clientY - current.start.y }
      setDragAt(null)
      moveTo(snapSpot(pointToSpot(at, area), area))
    },
    onPointerCancel: () => { drag.current = null; setDragAt(null) },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      // The click that ends a drag is not an open.
      if (dragged.current) { dragged.current = false; return }
      expand(event.detail === 0)
    },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (!dock.spot) return
      const next = stepSpot(dock.spot, event.key, area)
      if (!next) return
      event.preventDefault()
      moveTo(next)
    },
  }

  const ready = dock.spot === null || area.width > 0
  const box = dock.phase === 'closed' && dock.spot && area.width > 0 ? dragAt ?? spotToPoint(dock.spot, area) : null
  return { phase: dock.phase, ready, orientation, place, motion, foldSide, box, dragging: dragAt !== null, collapse, onToolbarKeyDown, boxHandlers }
}
