'use client'

import type { CSSProperties } from 'react'
import { CAMERA_3D_PRESETS, type Camera3DViewId } from '@/lib/board-3d-camera'

export function Camera3DIcon({ view }: { view: Camera3DViewId }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-[1.125rem]"
    >
      {/* Outer isometric cube silhouette */}
      <path d="M10 2.5 16.5 6.25v7.5L10 17.5 3.5 13.75v-7.5L10 2.5Z" />
      <path d="M10 10 16.5 6.25M10 10 3.5 6.25M10 10v7.5" strokeOpacity={view === 'back' ? 0.35 : 0.75} />
      {view === 'iso' ? (
        <>
          <polygon points="10,2.5 16.5,6.25 10,10 3.5,6.25" fill="currentColor" fillOpacity={0.14} stroke="none" />
          <polygon points="10,10 16.5,6.25 16.5,13.75 10,17.5" fill="currentColor" fillOpacity={0.28} stroke="none" />
        </>
      ) : null}
      {view === 'top' ? (
        <polygon points="10,2.5 16.5,6.25 10,10 3.5,6.25" fill="currentColor" fillOpacity={0.45} stroke="none" />
      ) : null}
      {view === 'front' ? (
        <polygon points="3.5,6.25 10,10 10,17.5 3.5,13.75" fill="currentColor" fillOpacity={0.45} stroke="none" />
      ) : null}
      {view === 'side' ? (
        <polygon points="10,10 16.5,6.25 16.5,13.75 10,17.5" fill="currentColor" fillOpacity={0.45} stroke="none" />
      ) : null}
      {view === 'back' ? (
        <path d="M10 2.5v7.5M10 10l6.5 3.75M10 10l-6.5 3.75" strokeDasharray="2 2" strokeWidth={1.6} />
      ) : null}
    </svg>
  )
}

/**
 * Shared glossy vertical 3D camera angle strip (Isometric, Top, Front, Side, Back)
 * used on both Whiteboard/Notebook 3D figures and Note 3D figures.
 */
export function Camera3DViewStrip({
  onSelect,
  className = '',
  style,
}: {
  onSelect: (view: Camera3DViewId) => void
  className?: string
  style?: CSSProperties
}) {
  return (
    <div
      role="toolbar"
      aria-label="3D camera angles"
      aria-orientation="vertical"
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      style={style}
      className={`gloss-panel pointer-events-auto flex flex-col items-center gap-0.5 rounded-2xl p-1 ${className}`}
    >
      {CAMERA_3D_PRESETS.map((preset) => (
        <div key={preset.id} className="group/tip relative">
          <button
            type="button"
            aria-label={`${preset.label} view`}
            onClick={() => onSelect(preset.id)}
            className="grid size-9 place-items-center rounded-xl text-foreground transition-colors hover:bg-button/15 hover:text-button"
          >
            <Camera3DIcon view={preset.id} />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none absolute right-full top-1/2 z-30 mr-2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-default bg-raised px-2 py-1 text-[0.6875rem] font-medium text-foreground opacity-0 shadow-md transition-opacity duration-100 group-hover/tip:opacity-100"
          >
            {preset.id === 'iso' ? 'Isometric view' : `${preset.label} view`}
          </span>
        </div>
      ))}
    </div>
  )
}
