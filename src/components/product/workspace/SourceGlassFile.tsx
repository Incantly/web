'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { assetsApi } from '../../../lib/api/assets'
import { AppIcon } from '../AppIcon'
import { SiteFavicon } from '../SiteFavicon'
import { sourceKindMeta, type SourceRecord } from './model'
import { SelectionCheckbox } from './bulkSelection'
import { StatusChip } from './ui'

// Client-side in-memory caches so PDFs and DOCX previews load once per session with zero backend snapshot storage.
const pdfBlobCache = new Map<string, string>()
const docxLinesCache = new Map<string, string[]>()

/**
 * Extracts readable paragraph lines from a `.docx` ZIP buffer right in the browser using native
 * `DecompressionStream('deflate-raw')` — no backend snapshot or external library required.
 */
async function extractDocxPreviewLines(buffer: ArrayBuffer): Promise<string[]> {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const decoder = new TextDecoder('utf-8')
  let offset = 0

  while (offset + 30 < bytes.length) {
    // Local file header signature: 0x04034b50
    if (view.getUint32(offset, true) !== 0x04034b50) break
    const method = view.getUint16(offset + 8, true)
    const compressedSize = view.getUint32(offset + 18, true)
    const nameLen = view.getUint16(offset + 26, true)
    const extraLen = view.getUint16(offset + 28, true)
    const nameStart = offset + 30
    const fileName = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen))
    const dataStart = nameStart + nameLen + extraLen

    if (fileName === 'word/document.xml' && compressedSize > 0 && dataStart + compressedSize <= bytes.length) {
      const slice = bytes.subarray(dataStart, dataStart + compressedSize)
      let xml = ''
      if (method === 0) {
        xml = decoder.decode(slice)
      } else if (method === 8 && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw')
        const stream = new Blob([slice]).stream().pipeThrough(ds)
        xml = await new Response(stream).text()
      }
      if (!xml) return []
      const doc = new DOMParser().parseFromString(xml, 'application/xml')
      const paragraphs = Array.from(doc.getElementsByTagName('w:p'))
      const lines: string[] = []
      for (const p of paragraphs) {
        const text = Array.from(p.getElementsByTagName('w:t'))
          .map((node) => node.textContent ?? '')
          .join('')
          .replace(/\s+/g, ' ')
          .trim()
        if (text) lines.push(text)
        if (lines.length >= 8) break
      }
      return lines
    }

    if (compressedSize === 0) break
    offset = dataStart + compressedSize
  }
  return []
}

function isPdfSource(source: SourceRecord): boolean {
  if (source.kind !== 'FILE') return false
  if (/\.pdf($|\?)/i.test(source.title)) return true
  if (source.pageCount != null && !/\.(docx?|pptx?|xlsx?|txt|md|mp3|wav|m4a|ogg|webm|flac|aac)($|\?)/i.test(source.title)) {
    return true
  }
  return false
}

function isDocxSource(source: SourceRecord): boolean {
  return source.kind === 'FILE' && /\.docx$/i.test(source.title)
}

function isAudioSource(source: SourceRecord): boolean {
  return source.kind === 'AUDIO_TRANSCRIPT' || /\.(mp3|wav|m4a|ogg|webm|flac|aac)$/i.test(source.title)
}

const MINI_BARS = [24, 52, 86, 44, 72, 95, 62, 34, 78, 90, 56, 38, 84, 68, 42, 60, 32, 48]

/**
 * Client-side preview sheet for a Library or Space source inside `gf-tile-page`:
 * - PDFs render a live scaled page-1 preview via an in-memory `blob:` URL (no backend thumbnail needed).
 * - `.docx` files parse and display their first real paragraphs in-browser (no backend thumbnail needed).
 * - Audio files show a clean miniature voice waveform.
 * - Web pages show the site's favicon, host, and clean article lines.
 */
function SourcePreviewSheet({ source, visible }: { source: SourceRecord; visible: boolean }) {
  const pdf = isPdfSource(source)
  const docx = isDocxSource(source)
  const audio = isAudioSource(source)
  const assetId = source.assetId

  const [pdfUrl, setPdfUrl] = useState<string | null>(() => (assetId ? pdfBlobCache.get(assetId) ?? null : null))
  const [pdfPainted, setPdfPainted] = useState(false)
  const [docxLines, setDocxLines] = useState<string[] | null>(() => (assetId ? docxLinesCache.get(assetId) ?? null : null))
  const [loading, setLoading] = useState(false)
  const paintTimerRef = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(paintTimerRef.current), [])

  useEffect(() => {
    if (!visible || !assetId || (!pdf && !docx)) return
    if (pdf && pdfBlobCache.has(assetId)) {
      setPdfUrl(pdfBlobCache.get(assetId) ?? null)
      return
    }
    if (docx && docxLinesCache.has(assetId)) {
      setDocxLines(docxLinesCache.get(assetId) ?? null)
      return
    }

    let cancelled = false
    setLoading(true)
    void (async () => {
      try {
        const { url } = await assetsApi.download(assetId)
        if (cancelled || !/^(https?:\/\/|\/)/i.test(url)) return
        const res = await fetch(url)
        if (!res.ok || cancelled) return
        const buf = await res.arrayBuffer()
        if (cancelled) return
        if (pdf) {
          const blobUrl = URL.createObjectURL(new Blob([buf], { type: 'application/pdf' }))
          pdfBlobCache.set(assetId, blobUrl)
          setPdfUrl(blobUrl)
        } else if (docx) {
          const lines = await extractDocxPreviewLines(buf)
          docxLinesCache.set(assetId, lines)
          setDocxLines(lines)
        }
      } catch {
        /* fall back cleanly to styled document sheet */
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => { cancelled = true }
  }, [visible, assetId, pdf, docx])

  if (pdf && pdfUrl) {
    return (
      <div className="relative h-full w-full overflow-hidden bg-raised">
        {!pdfPainted ? (
          <div className="absolute inset-0 z-10 overflow-hidden bg-raised px-4 pt-3.5" aria-hidden="true">
            <span className="block space-y-2">
              {[70, 92, 84, 60, 48].map((w) => (
                <i key={w} className="block h-1.5 animate-pulse rounded-full bg-foreground/[0.07]" style={{ width: `${w}%` }} />
              ))}
            </span>
          </div>
        ) : null}
        <iframe
          src={`${pdfUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
          title=""
          tabIndex={-1}
          aria-hidden="true"
          onLoad={() => {
            window.clearTimeout(paintTimerRef.current)
            // Give the browser's PDF renderer a brief moment to rasterize page 1 so its dark viewer backdrop never flashes
            paintTimerRef.current = window.setTimeout(() => setPdfPainted(true), 280)
          }}
          className={`pointer-events-none h-[260%] w-[260%] origin-top-left scale-[0.385] border-0 bg-white transition-opacity duration-200 ${
            pdfPainted ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>
    )
  }

  if (docx && docxLines && docxLines.length > 0) {
    return (
      <div className="h-full overflow-hidden px-4 pt-3.5" aria-hidden="true">
        <span className="block space-y-1">
          {docxLines.map((line, index) => (
            <span
              key={index}
              className={
                index === 0
                  ? 'block truncate font-display text-[0.85rem] leading-tight text-foreground'
                  : 'block truncate text-[0.6rem] leading-[0.95rem] text-muted'
              }
            >
              {line}
            </span>
          ))}
        </span>
      </div>
    )
  }

  if (audio) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-5" aria-hidden="true">
        <div className="flex h-10 w-full items-center justify-between gap-[3px]">
          {MINI_BARS.map((pct, i) => (
            <span key={i} style={{ height: `${pct}%` }} className="w-[2.5px] rounded-full bg-foreground/75" />
          ))}
        </div>
        <span className="font-mono text-[0.62rem] uppercase tracking-[0.1em] text-subtle">Audio</span>
      </div>
    )
  }

  if (source.kind === 'WEB_PAGE') {
    return (
      <div className="flex h-full flex-col justify-between px-4 py-3.5" aria-hidden="true">
        <div className="flex items-center gap-2">
          <SiteFavicon host={source.host} fallbackIcon="globe" className="size-4 shrink-0" />
          <span className="truncate font-mono text-[0.65rem] text-muted">{source.host ?? 'Web page'}</span>
        </div>
        <span className="block space-y-1.5">
          {[88, 94, 72, 60].map((w) => (
            <i key={w} className="block h-1.5 rounded-full bg-foreground/[0.07]" style={{ width: `${w}%` }} />
          ))}
        </span>
      </div>
    )
  }

  return (
    <div className="h-full overflow-hidden px-4 pt-3.5" aria-hidden="true">
      <span className="block space-y-2">
        {[72, 92, 84, 62, 48].map((w) => (
          <i
            key={w}
            className={`block h-1.5 rounded-full bg-foreground/[0.07] ${loading ? 'animate-pulse' : ''}`}
            style={{ width: `${w}%` }}
          />
        ))}
      </span>
    </div>
  )
}

/**
 * A Library or Space source rendered as a `GlassFile`-style grid card, with lazy client-side
 * previews for PDFs, `.docx` files, audio waveforms, and web pages.
 */
export function SourceGlassFile({
  source,
  metaText,
  onOpen,
  actions,
  selected = false,
  selectionActive = false,
  onToggleSelect,
}: {
  source: SourceRecord
  metaText?: string
  onOpen: () => void
  actions?: ReactNode
  selected?: boolean
  selectionActive?: boolean
  onToggleSelect?: (shiftKey: boolean) => void
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const meta = sourceKindMeta(source.kind)

  useEffect(() => {
    const el = cardRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '120px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={cardRef} className={`gf-tile group relative ${selected ? 'ring-2 ring-button' : ''}`}>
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
        aria-label={selectionActive ? `${selected ? 'Deselect' : 'Select'} ${source.title}` : `Open ${source.title}`}
        className="gf-tile-hit"
      />
      {onToggleSelect ? (
        <div className="absolute left-3 top-[0.95rem] z-[3]">
          <SelectionCheckbox
            variant="card"
            checked={selected}
            alwaysVisible={selectionActive}
            onToggle={onToggleSelect}
            label={`${selected ? 'Deselect' : 'Select'} ${source.title}`}
          />
        </div>
      ) : null}
      <div className="pointer-events-none relative flex min-h-11 items-center gap-2.5 pl-3 pr-12 pt-1.5">
        <span className={`gf-tile-icon transition-opacity ${onToggleSelect ? (selectionActive || selected ? 'opacity-0' : 'group-hover:opacity-0 group-focus-within:opacity-0') : ''}`}>
          {source.kind === 'WEB_PAGE' && source.host ? (
            <SiteFavicon host={source.host} fallbackIcon={meta.icon} className="size-3.5" />
          ) : (
            <AppIcon name={meta.icon} className="size-3.5" />
          )}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{source.title}</span>
      </div>
      {actions ? <div className="absolute right-1 top-1 z-[2]">{actions}</div> : null}
      <div className="gf-tile-page pointer-events-none">
        <SourcePreviewSheet source={source} visible={visible} />
      </div>
      <div className="pointer-events-none relative flex items-center justify-between gap-2 px-3 pb-2.5 pt-2">
        <span className="min-w-0 truncate text-xs text-muted">{metaText ?? meta.label}</span>
        <span className="pointer-events-auto">
          <StatusChip status={source.status} stage={source.stage} />
        </span>
      </div>
    </div>
  )
}
