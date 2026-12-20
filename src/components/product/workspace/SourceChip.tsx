'use client'

import { useId, useState } from 'react'
import { AppIcon } from '../AppIcon'
import { useNavigation } from '@/hooks/use-navigation'
import { safeExternalUrl } from '../../../lib/security/safeUrl'
import { sourceChipCopy, type ChipCitation } from './sourceChipModel'

/**
 * A small "where this came from" chip that sits in the text. Clicking it
 * opens a card with the source's name, kind and place (page, time, heading)
 * and an Open button. Esc or a click outside closes it.
 */
export function SourceChip({ citation }: { citation: ChipCitation }) {
  const copy = sourceChipCopy(citation)
  const { openSource, openNote } = useNavigation()
  // One element's own open state.
  const [open, setOpen] = useState(false)
  const cardId = useId()
  const href = copy.open?.kind === 'web' ? safeExternalUrl(copy.open.url) : undefined
  function go() {
    setOpen(false)
    if (copy.open?.kind === 'note') openNote(copy.open.noteId)
    else if (copy.open?.kind === 'source') openSource(copy.open.sourceId)
  }
  return <span className="relative inline-block align-baseline">
    <button type="button" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }} aria-expanded={open} aria-controls={cardId}
      aria-label={`Source: ${copy.title}${copy.where.length ? `, ${copy.where.join(', ')}` : ''}`}
      className={`inline-flex min-h-7 max-w-[16rem] items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors motion-reduce:transition-none ${open ? 'border-button bg-raised text-foreground' : 'border-default bg-surface text-muted hover:border-button hover:text-foreground'}`}>
      <AppIcon name={copy.kind === 'Your note' ? 'document' : copy.kind === 'Web page' ? 'globe' : 'file'} className="size-3.5 shrink-0" />
      <span className="truncate">{copy.label}</span>
    </button>
    {open ? <>
      <button type="button" tabIndex={-1} aria-hidden onClick={(e) => { e.stopPropagation(); setOpen(false) }} className="fixed inset-0 z-40 cursor-default" />
      <span id={cardId} role="dialog" aria-label={`Source: ${copy.title}`} onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }}
        className="gloss-panel gloss-pop absolute left-0 top-[calc(100%+0.4rem)] z-50 block w-[min(18rem,calc(100vw-2rem))] rounded-2xl p-3.5 text-left">
        <span className="flex items-start gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface text-muted"><AppIcon name={copy.kind === 'Your note' ? 'document' : copy.kind === 'Web page' ? 'globe' : 'file'} className="size-4" /></span>
          <span className="min-w-0">
            <span className="block break-words text-sm font-semibold text-foreground">{copy.title}</span>
            <span className="block text-xs text-muted">{[copy.kind, ...copy.where].join(' · ')}</span>
          </span>
        </span>
        {href ? <a href={href} target="_blank" rel="noopener noreferrer" autoFocus className="mt-3 flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-surface text-sm font-semibold text-foreground hover:bg-canvas">
          Open page<AppIcon name="link" className="size-3.5" /><span className="sr-only">(opens in a new tab)</span></a>
          : copy.open ? <button type="button" autoFocus onClick={go} className="mt-3 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-surface text-sm font-semibold text-foreground hover:bg-canvas">
            {copy.open.kind === 'note' ? 'Open note' : 'Open in Library'}</button>
          : null}
      </span>
    </> : null}
  </span>
}
