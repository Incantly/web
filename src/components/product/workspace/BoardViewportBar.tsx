'use client'

import { useEffect, useRef, useState } from 'react'
import { layoutBox, type Board } from '@incantly/board'
import type { BoardControls } from '@/hooks/use-board-controls'
import { BoardToolIcon } from './BoardToolIcon'

interface MinimapRect {
  id: string
  kind: string
  x: number
  y: number
  w: number
  h: number
}

/**
 * Compact glossy viewport bar (Zoom Out / % / Zoom In / Fit to Content / Minimap)
 * for navigating large whiteboards and jumping to items on the page.
 */
export function BoardViewportBar({
  board,
  controls,
  notebook,
}: {
  board: Board | null
  controls: BoardControls
  notebook: boolean
}) {
  const [zoomPct, setZoomPct] = useState(100)
  const [, setTick] = useState(0)
  const rafRef = useRef(0)

  // Track live zoom percentage and minimap state cleanly
  useEffect(() => {
    if (!board) return
    const sync = () => {
      const z = board.core.camera?.zoom ?? 1
      const nextPct = Math.round(z * 100)
      setZoomPct((prev) => (prev === nextPct ? prev : nextPct))
      setTick((n) => n + 1)
    }
    const schedule = () => {
      if (rafRef.current) return
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        sync()
      })
    }
    sync()
    const el = board.element
    const stopStore = board.core.store.on(schedule)
    el?.addEventListener('wheel', schedule, { passive: true })
    el?.addEventListener('pointerup', schedule, { passive: true })
    const timer = window.setInterval(sync, 450)
    return () => {
      stopStore()
      el?.removeEventListener('wheel', schedule)
      el?.removeEventListener('pointerup', schedule)
      window.clearInterval(timer)
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
    }
  }, [board])

  if (!board || controls.pageSize !== 'infinite') return null

  const core = board.core
  const camera = core.camera
  const pageId = core.pages.current
  const vw = board.element?.clientWidth || 1200
  const vh = board.element?.clientHeight || 800

  // Compute minimap geometry only when minimap is expanded
  const MAP_W = 196
  const MAP_H = 128
  let mapItems: MinimapRect[] = []
  let viewRect: { x: number; y: number; w: number; h: number } | null = null
  let worldBounds = { minX: 0, minY: 0, maxX: 1200, maxY: 800 }

  if (camera && pageId) {
    const shapes = core.store.shapesOn(pageId)
    const boxes: MinimapRect[] = []
    for (const shape of shapes) {
      if (shape.kind === 'group') continue
      const b = layoutBox(core, shape)
      if (!b) continue
      boxes.push({
        id: shape.id,
        kind: shape.kind,
        x: b.minX,
        y: b.minY,
        w: Math.max(8, b.maxX - b.minX),
        h: Math.max(8, b.maxY - b.minY),
      })
    }
    const vis = camera.visibleBounds(vw, vh, 0)
    let minX = vis.minX
    let minY = vis.minY
    let maxX = vis.maxX
    let maxY = vis.maxY
    for (const b of boxes) {
      if (b.x < minX) minX = b.x
      if (b.y < minY) minY = b.y
      if (b.x + b.w > maxX) maxX = b.x + b.w
      if (b.y + b.h > maxY) maxY = b.y + b.h
    }
    const padX = Math.max(120, (maxX - minX) * 0.12)
    const padY = Math.max(90, (maxY - minY) * 0.12)
    worldBounds = {
      minX: minX - padX,
      minY: minY - padY,
      maxX: maxX + padX,
      maxY: maxY + padY,
    }
    const worldW = Math.max(1, worldBounds.maxX - worldBounds.minX)
    const worldH = Math.max(1, worldBounds.maxY - worldBounds.minY)
    const scale = Math.min((MAP_W - 12) / worldW, (MAP_H - 12) / worldH)
    const offX = (MAP_W - worldW * scale) / 2
    const offY = (MAP_H - worldH * scale) / 2
    const toMap = (px: number, py: number) => ({
      x: offX + (px - worldBounds.minX) * scale,
      y: offY + (py - worldBounds.minY) * scale,
    })

    mapItems = boxes.map((b) => {
      const p = toMap(b.x, b.y)
      return {
        ...b,
        x: p.x,
        y: p.y,
        w: Math.max(3, b.w * scale),
        h: Math.max(3, b.h * scale),
      }
    })
    const vtl = toMap(vis.minX, vis.minY)
    viewRect = {
      x: vtl.x,
      y: vtl.y,
      w: Math.max(10, (vis.maxX - vis.minX) * scale),
      h: Math.max(8, (vis.maxY - vis.minY) * scale),
    }
  }

  const jumpToMapPoint = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!camera) return
    const rect = event.currentTarget.getBoundingClientRect()
    const mx = event.clientX - rect.left
    const my = event.clientY - rect.top
    const worldW = Math.max(1, worldBounds.maxX - worldBounds.minX)
    const worldH = Math.max(1, worldBounds.maxY - worldBounds.minY)
    const scale = Math.min((MAP_W - 12) / worldW, (MAP_H - 12) / worldH)
    const offX = (MAP_W - worldW * scale) / 2
    const offY = (MAP_H - worldH * scale) / 2
    const pageX = worldBounds.minX + (mx - offX) / scale
    const pageY = worldBounds.minY + (my - offY) / scale
    const z = camera.zoom
    camera.moveTo(pageX - vw / (2 * z), pageY - vh / (2 * z), z, performance.now())
    board.view?.requestFrame()
    setTick((n) => n + 1)
  }

  const btnClass =
    'grid size-8 shrink-0 place-items-center rounded-lg text-foreground transition-colors hover:bg-foreground/[0.06] motion-reduce:transition-none'

  return (
    <div
      onPointerDown={(event) => event.stopPropagation()}
      className={`pointer-events-auto absolute bottom-3 z-20 flex flex-col items-start gap-2 ${
        notebook ? 'left-[5.5rem]' : 'left-3'
      }`}
    >
      <div className="gloss-panel overflow-hidden rounded-2xl p-1.5">
        <div className="mb-1 flex items-center justify-between px-1.5">
          <span className="text-[0.65rem] font-semibold uppercase tracking-[0.06em] text-subtle">
            Page overview
          </span>
          <span className="text-[0.65rem] text-muted">Click to jump</span>
        </div>
        <svg
          width={MAP_W}
          height={MAP_H}
          onClick={jumpToMapPoint}
          aria-label="Page minimap — click to jump to area"
          className="block cursor-crosshair rounded-xl border border-foreground/10 bg-surface"
        >
          {mapItems.map((item) => (
            <rect
              key={item.id}
              x={item.x}
              y={item.y}
              width={item.w}
              height={item.h}
              rx={2}
              fill={
                item.kind === 'figure'
                  ? 'rgba(37, 99, 235, 0.28)'
                  : 'rgba(15, 23, 42, 0.16)'
              }
              stroke={item.kind === 'figure' ? 'rgba(37, 99, 235, 0.65)' : 'none'}
              strokeWidth={1}
            />
          ))}
          {viewRect ? (
            <rect
              x={viewRect.x}
              y={viewRect.y}
              width={viewRect.w}
              height={viewRect.h}
              rx={2}
              fill="rgba(37, 99, 235, 0.08)"
              stroke="var(--ui-button, #2563eb)"
              strokeWidth={1.5}
            />
          ) : null}
        </svg>
      </div>

      <div
        role="toolbar"
        aria-label="Viewport zoom controls"
        className="gloss-panel flex w-full items-center justify-between gap-0.5 rounded-2xl p-1"
      >
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => {
            controls.zoom('zoomOut')
            setTimeout(() => setZoomPct(Math.round((board.core.camera?.zoom ?? 1) * 100)), 30)
          }}
          className={btnClass}
        >
          <BoardToolIcon id="zoomOut" className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Reset zoom to 100%"
          title="Reset zoom (100%)"
          onClick={() => {
            controls.zoom('zoom100')
            setTimeout(() => setZoomPct(Math.round((board.core.camera?.zoom ?? 1) * 100)), 30)
          }}
          className="h-8 min-w-[3rem] rounded-lg px-1.5 text-center text-xs font-medium tabular-nums text-foreground transition-colors hover:bg-foreground/[0.06]"
        >
          {zoomPct}%
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => {
            controls.zoom('zoomIn')
            setTimeout(() => setZoomPct(Math.round((board.core.camera?.zoom ?? 1) * 100)), 30)
          }}
          className={btnClass}
        >
          <BoardToolIcon id="zoomIn" className="size-4" />
        </button>
        <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-foreground/10" />
        <button
          type="button"
          aria-label="Fit everything on page"
          title="Fit all items in view (⇧1)"
          onClick={() => {
            controls.zoom('zoomFit')
            setTimeout(() => setZoomPct(Math.round((board.core.camera?.zoom ?? 1) * 100)), 30)
          }}
          className={btnClass}
        >
          <BoardToolIcon id="zoomFit" className="size-4" />
        </button>
      </div>
    </div>
  )
}
