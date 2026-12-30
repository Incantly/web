'use client'

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { AppIcon, type IconName } from '../AppIcon'
import { renderMermaidSvg } from '../MermaidDiagram'
import { WORKSPACE_THEME_EVENT } from '@/lib/workspaceTheme'
import { CONTROLS, useFigureThumbnails } from '@/hooks/use-figure-thumbnail'
import { useNotePreview } from '@/hooks/use-note-preview'
import type { NoteIntentProps } from '@/hooks/use-note-prefetch'
import { SelectionCheckbox } from './bulkSelection'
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
  /** A board tile shows its paper instead of a note preview. */
  art?: 'lines' | 'dots'
  /** A board's preview picture URL; its paper shows while there is none or it fails to load. */
  picture?: string | null
  selected?: boolean
  selectionActive?: boolean
  onToggleSelect?: (shiftKey: boolean) => void
}

type Block = { kind: 'line'; line: PreviewLine } | { kind: 'figures'; lines: PreviewLine[] }

/** Figures next to each other in the note sit side by side on the card, as they do in the note. */
function blocksOf(lines: PreviewLine[]): Block[] {
  const blocks: Block[] = []
  for (const line of lines) {
    const last = blocks[blocks.length - 1]
    if (line.kind === 'figure' && last?.kind === 'figures') last.lines.push(line)
    else blocks.push(line.kind === 'figure' ? { kind: 'figures', lines: [line] } : { kind: 'line', line })
  }
  return blocks
}

const mermaidThumbCache = new Map<string, string>()

function MermaidThumb({ code }: { code: string }) {
  const [themeKey, setThemeKey] = useState(() => (typeof document !== 'undefined' ? document.documentElement.dataset.workspaceTheme ?? 'light' : 'light'))
  const cacheKey = `${themeKey}:${code}`
  const [svg, setSvg] = useState<string | null>(() => mermaidThumbCache.get(cacheKey) ?? null)

  useEffect(() => {
    const onTheme = () => setThemeKey(document.documentElement.dataset.workspaceTheme ?? 'light')
    window.addEventListener(WORKSPACE_THEME_EVENT, onTheme)
    return () => window.removeEventListener(WORKSPACE_THEME_EVENT, onTheme)
  }, [])

  useEffect(() => {
    const cached = mermaidThumbCache.get(cacheKey)
    if (cached) {
      setSvg(cached)
      return
    }
    let cancelled = false
    void renderMermaidSvg(code).then((rendered) => {
      if (cancelled || !rendered) return
      mermaidThumbCache.set(cacheKey, rendered)
      setSvg(rendered)
    })
    return () => { cancelled = true }
  }, [code, cacheKey])

  if (!svg) return <span className="my-1.5 block aspect-[8/5] w-full animate-pulse bg-foreground/[0.05]" />
  return (
    <span
      data-mermaid-thumb="true"
      className="my-1.5 block w-full overflow-hidden border border-default/60 bg-canvas/80 p-1.5 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-h-24 [&_svg]:max-w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

function FigureThumb({ src, loading }: { src: string | null | undefined; loading: boolean }) {
  // A local SVG data URL drawn in the page: nothing for the image optimizer to fetch.
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img src={src} alt="" width={480} height={300} className="block aspect-[8/5] w-full rounded-md bg-raised object-cover ring-1 ring-foreground/10" />
  return <span className={`block aspect-[8/5] w-full rounded-md bg-foreground/[0.05] ${loading ? 'animate-pulse' : ''}`} />
}

function Page({ lines, loading, thumbs, thumbsLoading }: { lines: PreviewLine[]; loading: boolean; thumbs: Record<string, string | null>; thumbsLoading: boolean }) {
  if (loading) return <span className="block space-y-2" aria-hidden="true">{[70, 92, 84, 60].map((w) => <i key={w} className="block h-1.5 animate-pulse rounded-full bg-foreground/[0.07]" style={{ width: `${w}%` }} />)}</span>
  if (!lines.length) return <span className="block space-y-2" aria-hidden="true">{[86, 92, 64, 88, 42].map((w) => <i key={w} className="block h-1.5 rounded-full bg-foreground/[0.06]" style={{ width: `${w}%` }} />)}</span>
  return <span className="block space-y-1" aria-hidden="true">
    {blocksOf(lines).map((block, index) => {
      if (block.kind === 'figures') {
        // Slider panels have no picture, so they drop out once their figures have loaded.
        const shown = block.lines.filter((line) => !line.figureId || thumbs[line.figureId] !== CONTROLS)
        if (!shown.length) return null
        return <span key={index} className={`my-1.5 grid gap-1.5 ${shown.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {shown.slice(0, 2).map((line, at) => <FigureThumb key={`${line.figureId ?? 'fig'}-${at}`} src={line.figureId ? thumbs[line.figureId] : null} loading={thumbsLoading} />)}
        </span>
      }
      const { line } = block
      if (line.kind === 'mermaid') return <MermaidThumb key={index} code={line.text} />
      return line.kind === 'heading'
        ? <span key={index} className="block truncate pt-0.5 font-display text-[0.95rem] leading-tight text-foreground">{line.text}</span>
        : <span key={index} className="block truncate text-[0.6rem] leading-[0.95rem] text-muted">{line.kind === 'item' ? '• ' : ''}{line.text}</span>
    })}
  </span>
}

/** A board's preview from the server, or `fallback` when it fails to load. */
export function BoardPicture({ src, className, fallback = null, frameClassName }: { src: string; className: string; fallback?: ReactNode; frameClassName?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  if (failed === src) return <>{fallback}</>
  // Same-origin API bytes behind the session cookie: the image optimizer could not fetch them.
  // eslint-disable-next-line @next/next/no-img-element
  const image = <img src={src} alt="" width={480} height={300} loading="lazy" decoding="async" onError={() => setFailed(src)} className={className} />
  return frameClassName ? <div className={frameClassName}>{image}</div> : image
}

/** Paper art for a board tile with no preview yet: ruled lines for a notebook, dots for a whiteboard. */
const BOARD_ART: Record<'lines' | 'dots', CSSProperties> = {
  lines: { backgroundImage: 'repeating-linear-gradient(to bottom, transparent 0 15px, var(--ui-border) 15px 16px)' },
  dots: { backgroundImage: 'radial-gradient(circle, var(--ui-border) 1.2px, transparent 1.6px)', backgroundSize: '14px 14px' },
}

function NotePage({ id }: { id: string }) {
  const preview = useNotePreview(id)
  const figures = useFigureThumbnails(preview.shownFigureIds, preview.figureIds)
  return <div className="h-full overflow-hidden px-4 pt-3.5"><Page lines={preview.lines} loading={preview.loading} thumbs={figures.thumbs} thumbsLoading={figures.loading} /></div>
}

/**
 * A note or board as a file tile: a soft frame with its type icon, name and menu on top, and a
 * white page below: a note's first lines with its figures drawn as real pictures, or a board's paper.
 */
export function GlassFile({ id, name, meta, icon, onOpen, intent, badge, actions, art, picture, selected = false, selectionActive = false, onToggleSelect }: GlassFileProps) {
  return <div className={`gf-tile group relative ${selected ? 'ring-2 ring-button' : ''}`}>
    <button
      type="button"
      onClick={(event) => {
        if (selectionActive && onToggleSelect) {
          event.preventDefault()
          onToggleSelect(event.shiftKey)
          return
        }
        onOpen()
      }}
      {...(selectionActive ? {} : intent)}
      aria-label={selectionActive ? `${selected ? 'Deselect' : 'Select'} ${name}` : `Open ${name}`}
      className="gf-tile-hit"
    />
    {onToggleSelect ? (
      <div className="absolute left-3 top-[0.95rem] z-[3]">
        <SelectionCheckbox
          variant="card"
          checked={selected}
          alwaysVisible={selectionActive}
          onToggle={onToggleSelect}
          label={`${selected ? 'Deselect' : 'Select'} ${name}`}
        />
      </div>
    ) : null}
    <div className="pointer-events-none relative flex min-h-11 items-center gap-2.5 pl-3 pr-12 pt-1.5">
      <span className={`gf-tile-icon transition-opacity ${onToggleSelect ? (selectionActive || selected ? 'opacity-0' : 'group-hover:opacity-0 group-focus-within:opacity-0') : ''}`}><AppIcon name={icon} className="size-3.5" /></span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{name}</span>
    </div>
    {actions ? <div className="absolute right-1 top-1 z-[2]">{actions}</div> : null}
    <div className="gf-tile-page pointer-events-none">
      {art ? picture
        ? <BoardPicture src={picture} frameClassName="h-full overflow-hidden px-4 pt-3.5" className="block aspect-[8/5] w-full rounded-md bg-raised object-cover ring-1 ring-foreground/10"
          fallback={<div aria-hidden="true" className="h-full" style={BOARD_ART[art]} />} />
        : <div aria-hidden="true" className="h-full" style={BOARD_ART[art]} />
        : <NotePage id={id} />}
    </div>
    <div className="pointer-events-none flex min-h-8 items-center gap-2 px-3 pb-1 text-xs text-muted"><span className="min-w-0 truncate">{meta}</span>{badge}</div>
  </div>
}
