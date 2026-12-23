'use client'

import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import type { Board, StyleField, StyleValues } from '@incantly/board'
import { eraserStyleSections, styleSections, styleTitle, styleVisible, type StyleSection } from '@/components/product/workspace/boardStyleModel'
import { getBoardEraserStyle } from '@/lib/board-eraser-style'

export type BoardStyleControls = {
  /** True when the chosen tool or the selection has a style to change. */
  visible: boolean
  /** What the style is for: `pen`, `highlighter`, `shape`, `selection` or `none`. */
  target: string
  /** The stroke colour in use, when there is one (the folded toolbar tints its icon with it). */
  color: string | null
  /** The collapsed button's label ("Pen style", "Selection style"). */
  title: string
  sections: StyleSection[]
  /** The first stroke colour, for a colour input with no usable value. */
  defaultColor: string
  /** The last change the board refused. */
  error: string | null
  /** Sets one field for the chosen tool and the selected shapes. `fromPointer`: give the keys back to the board after. */
  set: <F extends StyleField>(field: F, value: StyleValues[F], fromPointer?: boolean) => void
  /** Sets the eraser's mode (`whole` stroke vs `partial`). */
  setEraserMode: (mode: 'whole' | 'partial', fromPointer?: boolean) => void
  /** Sets the eraser's radius in screen pixels (4–40). */
  setEraserSize: (radius: number) => void
}

/**
 * The board screen's style panel over one mounted SDK board (`style`, `setStyle`, `onStyle`, `palette`): what the chosen
 * tool or selection draws with, and one field changed at a time. No shared state, so no provider.
 */
export function useBoardStyle(board: Board | null, activeTool?: string): BoardStyleControls {
  // The SDK owns the style; each change it reports bumps this, and the style is read fresh.
  const [version, bump] = useReducer((n: number) => n + 1, 0)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => board?.onStyle(() => bump()), [board])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` is the SDK's change signal
  const style = useMemo(() => board?.style() ?? null, [board, version])

  const set = useCallback(<F extends StyleField>(field: F, value: StyleValues[F], fromPointer = false) => {
    if (!board) return
    const result = board.setStyle(field, value)
    setError(result.ok ? null : result.message)
    if (fromPointer) board.element?.querySelector<HTMLElement>('[role="application"]')?.focus({ preventScroll: true })
  }, [board])

  const setEraserMode = useCallback((mode: 'whole' | 'partial', fromPointer = false) => {
    const eraser = getBoardEraserStyle(board)
    if (!eraser) return
    eraser.mode = mode
    bump()
    if (fromPointer) board?.element?.querySelector<HTMLElement>('[role="application"]')?.focus({ preventScroll: true })
  }, [board])

  const setEraserSize = useCallback((radius: number) => {
    const eraser = getBoardEraserStyle(board)
    if (!eraser) return
    eraser.radius = Math.min(40, Math.max(4, Math.round(radius)))
    bump()
  }, [board])

  const currentTool = activeTool ?? board?.tool ?? null
  const eraserStyle = currentTool === 'eraser' ? getBoardEraserStyle(board) : null

  const sections = useMemo(() => {
    if (eraserStyle) return eraserStyleSections(eraserStyle.mode, eraserStyle.radius)
    return board && style ? styleSections(style, board.palette) : []
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` refreshes mutable eraserStyle fields
  }, [board, style, eraserStyle, version])

  if (eraserStyle) {
    return {
      visible: true,
      target: 'eraser',
      color: null,
      title: 'Eraser options',
      sections,
      defaultColor: board?.palette.stroke[0] ?? '',
      error: null,
      set,
      setEraserMode,
      setEraserSize,
    }
  }

  return {
    visible: styleVisible(style),
    target: style?.target ?? 'none',
    color: style && !style.mixed.includes('color') ? style.values.color ?? null : null,
    title: style ? styleTitle(style) : 'Style',
    sections,
    defaultColor: board?.palette.stroke[0] ?? '',
    error,
    set,
    setEraserMode,
    setEraserSize,
  }
}
