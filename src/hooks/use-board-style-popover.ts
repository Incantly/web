'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Board } from '@incantly/board'
import { openAnchor, placePopover, SELECTION_ANCHOR, toolClick, TOOL_STYLE_TARGETS, type Placement } from '@/components/product/workspace/boardStylePopoverModel'

export type BoardStylePopover = {
  /** What the popover hangs under (a tool id or `selection`), or null when it is closed. */
  anchor: string | null
  /** The tools on the bar that have a style of their own, for the "click again for options" dot. */
  styled: ReadonlySet<string>
  /** True while something is selected: the toolbar shows the selection's style button. */
  selection: boolean
  /** A click on a tool's button: picks it, or toggles its popover when it is already chosen. */
  clickTool: (id: string, fromPointer: boolean) => void
  /** The selection style button. */
  toggleSelection: (fromPointer: boolean) => void
  close: () => void
  /** Where the popover is drawn, measured from its button; null until measured. */
  placement: Placement | null
  /** The popover element's ref callback, so it can be measured and focused. */
  attach: (element: HTMLElement | null) => void
}

/** The toolbar button the popover hangs under. */
const anchorIn = (toolbar: HTMLElement | null, id: string) => toolbar?.querySelector<HTMLElement>(`[data-style-anchor="${CSS.escape(id)}"]`) ?? null

/**
 * The style popover under a toolbar tool: the second click on the chosen tool opens it under that button, the button
 * again, Esc, a press on the board or another tool closes it. `toolbar` is the toolbar's element: the anchor buttons carry
 * `data-style-anchor`. One element's state, so no provider.
 */
export function useBoardStylePopover(board: Board | null, tool: string, target: string, toolIds: readonly string[], setTool: (id: string, fromPointer?: boolean) => void, toolbar: RefObject<HTMLElement | null>, moved: unknown, orientation: 'horizontal' | 'vertical' = 'horizontal'): BoardStylePopover {
  const [chosen, setChosen] = useState<string | null>(null)
  const [placement, setPlacement] = useState<Placement | null>(null)
  const popoverRef = useRef<HTMLElement | null>(null)
  // The element mounts a render after the anchor is set; this re-runs the measuring once it is there.
  const [mounted, setMounted] = useState<HTMLElement | null>(null)
  const setPopover = useCallback((element: HTMLElement | null) => { popoverRef.current = element; setMounted(element) }, [])
  // Opened from the keyboard: focus goes into the popover once, and back to its button when it closes.
  const byKey = useRef(false)
  const focusPending = useRef(false)
  const anchor = openAnchor(chosen, tool, target)

  // Ink and shape tools have their own style; which ones is fixed per tool, so it is read once per board and tool list.
  const toolKey = toolIds.join(',')
  const styled = useMemo(() => {
    const set = new Set<string>()
    if (board) {
      for (const id of toolKey.split(',')) {
        if (id && (id === 'eraser' || TOOL_STYLE_TARGETS.has(board.style(id).target))) set.add(id)
      }
    }
    return set
  }, [board, toolKey])


  const close = useCallback(() => {
    setChosen((current) => {
      if (current && byKey.current && popoverRef.current?.contains(document.activeElement)) anchorIn(toolbar.current, current)?.focus()
      return null
    })
    byKey.current = false
  }, [toolbar])

  const clickTool = useCallback((id: string, fromPointer: boolean) => {
    const next = toolClick(tool, id, anchor, styled.has(id))
    if (next.pick) setTool(id, fromPointer)
    byKey.current = !fromPointer && next.open !== null
    focusPending.current = byKey.current
    setChosen(next.open)
  }, [tool, anchor, styled, setTool])

  const toggleSelection = useCallback((fromPointer: boolean) => {
    const opening = anchor !== SELECTION_ANCHOR
    byKey.current = !fromPointer && opening
    focusPending.current = byKey.current
    setChosen(opening ? SELECTION_ANCHOR : null)
  }, [anchor])

  // Esc anywhere closes it first (before the toolbar or the board see the key); a press on the board closes it too.
  useEffect(() => {
    if (!anchor) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); close() } }
    const surface = board?.element
    const onPress = () => close()
    window.addEventListener('keydown', onKey, true)
    surface?.addEventListener('pointerdown', onPress, true)
    return () => { window.removeEventListener('keydown', onKey, true); surface?.removeEventListener('pointerdown', onPress, true) }
  }, [anchor, board, close])

  // Measured under its button before paint, and again when the window, the popover or the toolbar's place changes.
  useLayoutEffect(() => {
    const popover = popoverRef.current
    if (!anchor || !popover) { setPlacement(null); return }
    const place = () => {
      const button = anchorIn(toolbar.current, anchor)
      if (!button) return
      const rect = button.getBoundingClientRect()
      setPlacement(placePopover(rect, { width: popover.offsetWidth, height: popover.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }, orientation))
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(popover)
    window.addEventListener('resize', place)
    return () => { watch.disconnect(); window.removeEventListener('resize', place) }
  }, [anchor, toolbar, moved, mounted, orientation])

  // Opened from the keyboard: the first control takes focus.
  useEffect(() => {
    if (!anchor || !placement || !focusPending.current) return
    focusPending.current = false
    popoverRef.current?.querySelector<HTMLElement>('button, input, [tabindex]')?.focus({ preventScroll: true })
  }, [anchor, placement])

  return { anchor, styled, selection: target === 'selection', clickTool, toggleSelection, close, placement, attach: setPopover }
}
