'use client'

// Minimal citation markers and collapsible reference list styled after beui.dev/components/agents/citations
// using Incantly's semantic color tokens.

import { useId, useState, type ReactNode } from 'react'
import { AppIcon, type IconName } from '../AppIcon'
import { SiteFavicon } from '../SiteFavicon'
import { safeExternalUrl } from '../../../lib/security/safeUrl'

export type CitationItem = {
  id: string
  title: ReactNode
  /** Inline muted label beside the title, e.g. "w3.org", "Page 4", or "SS Lee · 2021". */
  detail?: ReactNode
  /** Optional extra metadata (e.g. paper identifiers), shown via tooltip to keep rows single-line. */
  meta?: ReactNode
  icon?: IconName
  onOpen?: () => void
  /** External page URL (web/paper citations): opens in a new tab and supplies the company favicon. */
  href?: string
  /** Open-access PDF URL (paper citations): rendered as a compact inline PDF pill. */
  pdfUrl?: string
  /** Optional one-click action to index this external link/PDF into the user's Space or Library. */
  onSaveToLibrary?: () => Promise<void>
  /** Label for the save action (e.g. "Add to Space" or "Add to Library"). */
  saveLabel?: string
}

export function citationTargetId(prefix: string, citationId: string) {
  return `${prefix}-${citationId.replace(/[^a-zA-Z0-9_-]/g, '-')}`
}

/** Shared height-and-fade reveal for collapsible agent content. Closed content is inert. */
export function Disclosure({ id, open, children, className = '' }: { id?: string; open: boolean; children: ReactNode; className?: string }) {
  return <div id={id} inert={!open} aria-hidden={!open}
    className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'} ${className}`}>
    <div className="min-h-0 overflow-hidden">{children}</div>
  </div>
}

/** Inline numbered marker. Selecting it reveals, highlights, and focuses the matching row. */
export function Citation({ citationId, index, idPrefix, label, onSelect }: { citationId: string; index: number; idPrefix: string; label?: string; onSelect?: (citationId: string) => void }) {
  return <button type="button" onClick={() => onSelect?.(citationId)} aria-label={label ?? `View citation ${index}`} aria-controls={citationTargetId(idPrefix, citationId)}
    className="mx-0.5 inline-flex min-w-5 -translate-y-0.5 items-center justify-center rounded-full bg-surface px-1.5 py-0.5 align-baseline text-[0.7rem] font-semibold leading-none text-muted tabular-nums transition-colors hover:bg-[#2B62D9]/15 hover:text-[#2B62D9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/50">
    {index}
  </button>
}

function ExternalLinkGlyph({ className = 'size-3.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  )
}

/** Bare 16px company favicon (no heavy border box), falling back cleanly to the source icon. */
export function CitationFavicon({ url, icon = 'document', className = 'size-4' }: { url?: string | null; icon?: IconName; className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center text-muted ${className}`}>
      {url ? <SiteFavicon url={url} fallbackIcon={icon} className="size-full" /> : <AppIcon name={icon} className="size-full" />}
    </span>
  )
}

/** Overlapping circular favicons summarising a source list. */
export function CitationStack({ citations, limit = 3, className = '' }: { citations: CitationItem[]; limit?: number; className?: string }) {
  return <span aria-hidden="true" className={`flex -space-x-1.5 ${className}`}>
    {citations.slice(0, limit).map((citation) => (
      <span key={citation.id} className="grid size-5 shrink-0 place-items-center overflow-hidden rounded-full bg-raised ring-2 ring-raised">
        <CitationFavicon icon={citation.icon} url={citation.href ?? citation.pdfUrl} className="size-3.5" />
      </span>
    ))}
  </span>
}

function CitationSaveButton({ onSave, label }: { onSave: () => Promise<void>; label: string }) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  async function handleClick(event: React.MouseEvent) {
    event.preventDefault()
    event.stopPropagation()
    if (state === 'saving' || state === 'saved') return
    setState('saving')
    try {
      await onSave()
      setState('saved')
    } catch {
      setState('error')
    }
  }
  return (
    <button
      type="button"
      onClick={(e) => void handleClick(e)}
      disabled={state === 'saving' || state === 'saved'}
      title={state === 'saved' ? 'Indexed in your library' : label}
      aria-label={state === 'saved' ? 'Saved' : label}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[0.7rem] font-medium transition-colors ${
        state === 'saved'
          ? 'border-accent/30 bg-accent/10 text-accent'
          : state === 'error'
            ? 'border-danger/40 bg-danger-surface text-danger hover:bg-danger-surface/80'
            : 'border-default bg-surface text-muted hover:border-strong hover:text-foreground'
      }`}
    >
      <AppIcon name={state === 'saved' ? 'check' : 'plus'} className="size-3" />
      <span>{state === 'saving' ? 'Adding…' : state === 'saved' ? 'Saved' : state === 'error' ? 'Retry' : label}</span>
    </button>
  )
}

function CitationRow({ citation, index, idPrefix, highlighted = false }: { citation: CitationItem; index: number; idPrefix: string; highlighted?: boolean }) {
  const id = citationTargetId(idPrefix, citation.id)
  const href = safeExternalUrl(citation.href)
  const pdfUrl = safeExternalUrl(citation.pdfUrl)
  const faviconUrl = href ?? pdfUrl
  const titleHint = typeof citation.meta === 'string' ? citation.meta : undefined

  const highlightClass = highlighted ? 'bg-[#2B62D9]/10 ring-1 ring-[#2B62D9]/30' : ''
  const rowBase = `group/cite flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors duration-150 ${highlightClass}`

  const lead = (
    <>
      <CitationFavicon icon={citation.icon} url={faviconUrl} className="size-4" />
      <span className="flex min-w-0 flex-1 items-baseline gap-2 overflow-hidden">
        <span className="min-w-0 truncate text-[0.875rem] font-medium text-foreground">{citation.title}</span>
        {citation.detail ? <span className="shrink-0 truncate max-w-[42%] text-xs text-muted">{citation.detail}</span> : null}
      </span>
    </>
  )

  const badge = (
    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface text-[0.7rem] font-medium text-muted tabular-nums">
      {index}
    </span>
  )

  if (href && pdfUrl) {
    return (
      <div id={id} tabIndex={-1} title={titleHint} className={`${rowBase} hover:bg-surface`}>
        <a href={href} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-2.5 focus-visible:outline-none">
          {lead}
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        <a
          href={pdfUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Open PDF"
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[0.7rem] font-medium text-muted transition-colors hover:bg-[#2B62D9]/12 hover:text-[#2B62D9]"
        >
          PDF
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        {citation.onSaveToLibrary ? <CitationSaveButton onSave={citation.onSaveToLibrary} label={citation.saveLabel ?? 'Add to Library'} /> : null}
        {badge}
        <a href={href} target="_blank" rel="noopener noreferrer" aria-label="Open link" className="text-muted transition-colors group-hover/cite:text-foreground">
          <ExternalLinkGlyph className="size-3.5 shrink-0" />
        </a>
      </div>
    )
  }

  const primaryHref = href ?? pdfUrl
  if (primaryHref) {
    return (
      <div id={id} tabIndex={-1} title={titleHint} className={`${rowBase} hover:bg-surface`}>
        <a href={primaryHref} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-2.5 focus-visible:outline-none">
          {lead}
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        {citation.onSaveToLibrary ? <CitationSaveButton onSave={citation.onSaveToLibrary} label={citation.saveLabel ?? 'Add to Library'} /> : null}
        {badge}
        <a href={primaryHref} target="_blank" rel="noopener noreferrer" aria-label="Open link" className="text-muted transition-colors group-hover/cite:text-foreground">
          <ExternalLinkGlyph className="size-3.5 shrink-0" />
        </a>
      </div>
    )
  }

  if (citation.onOpen) {
    return (
      <button id={id} type="button" onClick={citation.onOpen} title={titleHint} className={`${rowBase} hover:bg-surface`}>
        {lead}
        {badge}
      </button>
    )
  }

  return (
    <div id={id} tabIndex={-1} title={titleHint} className={rowBase}>
      {lead}
      {badge}
    </div>
  )
}

export function CitationList({ citations, idPrefix, highlightedId, className = '' }: { citations: CitationItem[]; idPrefix: string; highlightedId?: string | null; className?: string }) {
  return <ol className={`grid gap-0.5 ${className}`}>
    {citations.map((citation, index) => (
      <li
        key={citation.id}
        style={{ animationDelay: `${Math.min(index, 6) * 30}ms` }}
        className="min-w-0 animate-[citation-in_180ms_ease-out_both] motion-reduce:animate-none"
      >
        <CitationRow citation={citation} index={index + 1} idPrefix={idPrefix} highlighted={highlightedId === citation.id} />
      </li>
    ))}
  </ol>
}

/** Minimal "Sources N ▾" disclosure matching the clean single-line layout. */
export function Citations({ citations, title = 'Sources', open, defaultOpen = false, onOpenChange, idPrefix, highlightedId }: { citations: CitationItem[]; title?: ReactNode; open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void; idPrefix: string; highlightedId?: string | null }) {
  const contentId = useId()
  const [internal, setInternal] = useState(defaultOpen)
  const current = open ?? internal
  const setOpen = (next: boolean) => { if (open === undefined) setInternal(next); onOpenChange?.(next) }
  return <div className="w-full text-sm">
    <button type="button" aria-expanded={current} aria-controls={contentId} onClick={() => setOpen(!current)}
      className="-ml-1 inline-flex min-h-9 items-center gap-2 rounded-lg px-1.5 text-left text-muted transition-colors hover:text-foreground">
      <AppIcon name="library" className="size-4 shrink-0" />
      <span className="text-sm font-medium">{title}</span>
      <span className="grid min-w-5 place-items-center rounded-full bg-surface px-1.5 py-0.5 text-[0.7rem] font-medium tabular-nums">{citations.length}</span>
      <AppIcon name="chevron" className={`size-3.5 transition-transform duration-200 motion-reduce:transition-none ${current ? '-rotate-90' : 'rotate-90'}`} />
    </button>
    <Disclosure id={contentId} open={current}><CitationList citations={citations} idPrefix={idPrefix} highlightedId={highlightedId} className="mt-1" /></Disclosure>
  </div>
}
