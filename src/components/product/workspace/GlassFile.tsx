'use client'

import { useRef, type ReactNode } from 'react'
import { AppIcon, type IconName } from '../AppIcon'
import { usePointerTilt } from '@/hooks/use-glass-folder'
import type { NoteIntentProps } from '@/hooks/use-note-prefetch'
import { SheetLines } from './GlassFolder'

type GlassFileProps = {
  name: string
  meta?: string
  kind: string
  icon: IconName
  onOpen: () => void
  intent?: NoteIntentProps
  badge?: ReactNode
  actions?: ReactNode
}

/**
 * A lone paper sheet for a note or a board, the same paper as inside a glass folder.
 * Hover lifts it with a spring and the pointer tilts it.
 */
export function GlassFile({ name, meta, kind, icon, onOpen, intent, badge, actions }: GlassFileProps) {
  const ref = useRef<HTMLDivElement>(null)
  usePointerTilt(ref)
  return <div ref={ref} className="gf-file">
    <span className="gf-file-shadow" aria-hidden="true" />
    <button type="button" className="gf-file-paper" onClick={onOpen} {...intent} aria-label={`Open ${name}`}>
      <SheetLines />
      <span className="gf-sheet-head"><span className="gf-sheet-name">{name}</span>{meta ? <span className="gf-sheet-meta">{meta}</span> : null}</span>
      <span className="gf-file-kind"><AppIcon name={icon} className="size-3.5" />{kind}{badge}</span>
    </button>
    {actions ? <div className="gf-file-actions">{actions}</div> : null}
  </div>
}
