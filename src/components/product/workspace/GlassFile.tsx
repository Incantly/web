'use client'

import { type ReactNode } from 'react'
import { AppIcon, type IconName } from '../AppIcon'
import { useNotePreview } from '@/hooks/use-note-preview'
import type { NoteIntentProps } from '@/hooks/use-note-prefetch'
import type { PreviewLine } from './notePreviewModel'

type GlassFileProps = {
  id: string
  name: string
  meta?: string
  icon: IconName
  onOpen: () => void
  intent?: NoteIntentProps
  badge?: ReactNode
  actions?: ReactNode
}

function Page({ lines, loading }: { lines: PreviewLine[]; loading: boolean }) {
  if (loading) return <span className="block space-y-2" aria-hidden="true">{[70, 92, 84, 60].map((w) => <i key={w} className="block h-1.5 animate-pulse rounded-full bg-foreground/[0.07]" style={{ width: `${w}%` }} />)}</span>
  if (!lines.length) return <span className="block space-y-2" aria-hidden="true">{[86, 92, 64, 88, 42].map((w) => <i key={w} className="block h-1.5 rounded-full bg-foreground/[0.06]" style={{ width: `${w}%` }} />)}</span>
  return <span className="block space-y-1" aria-hidden="true">
    {lines.map((line, index) => line.kind === 'figure'
      ? <span key={index} className="relative my-1.5 flex h-16 items-end overflow-hidden rounded-lg bg-viz-stage px-2.5 pb-2">
          <svg viewBox="0 0 120 40" className="absolute h-12 w-[calc(100%-2rem)] -translate-y-2 text-viz-1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M0 20 C 10 4, 20 4, 30 20 S 50 36, 60 20 S 80 4, 90 20 S 110 36, 120 20" /><path className="text-viz-3" stroke="currentColor" opacity=".7" d="M0 20 C 10 36, 20 36, 30 20 S 50 4, 60 20 S 80 36, 90 20 S 110 4, 120 20" /></svg>
          <span className="relative truncate text-[0.6rem] font-medium text-viz-label">{line.text}</span>
        </span>
      : line.kind === 'heading'
      ? <span key={index} className="block truncate pt-0.5 font-display text-[0.95rem] leading-tight text-foreground">{line.text}</span>
      : <span key={index} className="block truncate text-[0.6rem] leading-[0.95rem] text-muted">{line.kind === 'item' ? '• ' : ''}{line.text}</span>)}
  </span>
}

/**
 * A note or board as a file tile: a soft frame with its type icon, name and menu on top, and a
 * white page below showing the first lines of the note. Hover lifts it and raises the page.
 */
export function GlassFile({ id, name, meta, icon, onOpen, intent, badge, actions }: GlassFileProps) {
  const preview = useNotePreview(id)
  return <div className="gf-tile group relative">
    <button type="button" onClick={onOpen} {...intent} aria-label={`Open ${name}`} className="gf-tile-hit" />
    <div className="pointer-events-none relative flex min-h-11 items-center gap-2.5 pl-3 pr-12 pt-1.5">
      <span className="gf-tile-icon"><AppIcon name={icon} className="size-3.5" /></span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{name}</span>
    </div>
    {actions ? <div className="absolute right-1 top-1 z-[2]">{actions}</div> : null}
    <div className="gf-tile-page pointer-events-none">
      <div className="h-full overflow-hidden px-4 pt-3.5"><Page lines={preview.lines} loading={preview.loading} /></div>
          </div>
    <div className="pointer-events-none flex min-h-8 items-center gap-2 px-3 pb-1 text-xs text-muted"><span className="min-w-0 truncate">{meta}</span>{badge}</div>
  </div>
}
