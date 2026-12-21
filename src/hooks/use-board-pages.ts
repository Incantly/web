'use client'

import { useEffect, useState } from 'react'
import type { Board } from '@incantly/board'
import { RAIL_PICTURE, RAIL_REFRESH_MS, mergePictures } from '@/components/product/workspace/boardPageRailModel'

/**
 * Pictures of a notebook's pages for its rail (`board.picture`), kept fresh from `board.onPages`: a page whose shapes
 * or settings changed is drawn again 800 ms after the last change; going to another page draws at once. No shared
 * state, so no provider. `enabled` false (a whiteboard) draws nothing.
 */
export function useBoardPagePictures(board: Board | null, enabled: boolean): Record<string, string> {
  const [pictures, setPictures] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!board || !enabled) return
    const pending = new Set<string>()
    let timer: number | undefined
    const live = () => board.core.pages.list().map((page) => page.id)
    const draw = (ids: Iterable<string>) => {
      const now = live()
      const exists = new Set(now)
      const drawn: Record<string, string> = {}
      for (const id of ids) {
        if (!exists.has(id)) continue
        const picture = board.picture(id, RAIL_PICTURE)
        if (picture.ok) drawn[id] = picture.value
      }
      setPictures((previous) => mergePictures(previous, drawn, now))
    }
    const flush = () => {
      window.clearTimeout(timer)
      timer = undefined
      const ids = [...pending]
      pending.clear()
      draw(ids)
    }
    const first = window.setTimeout(() => draw(live()), 0)
    const stop = board.onPages((change) => {
      for (const id of change.pages) pending.add(id)
      if (change.kind === 'current') { flush(); return }
      window.clearTimeout(timer)
      timer = window.setTimeout(flush, RAIL_REFRESH_MS)
    })
    return () => { stop(); window.clearTimeout(first); window.clearTimeout(timer) }
  }, [board, enabled])

  return pictures
}
