import katex from 'katex'
import { renderMermaidSvg } from '@/components/product/MermaidDiagram'
import { parseSlidersFromScript } from '@/components/product/workspace/figureModel'
import {
  PAGE_PRESETS, documentToHtml, exportMarkdown, exportText, formatHeaderFooterField, headerFooterDocumentTitle, normalizeHeaderFooterContent, normalizePageSetup, serializeIncantlyDocument,
  type ExportResult, type HeaderFooterLine, type HeaderFooterParagraphNode, type IncantlyDocument, type PageHeaderFooterVariants,
} from '@incantly/canvas-core/document'
import { evaluateLiveExpr, NoteParamsStore } from './noteParams'
import { planPages } from './paginationExtension'
import { headerFooterRowElements, pageHeaderFooterLines, pageMetrics, type PageMetrics } from './pageChrome'

export type WebExportFormat = 'inc' | 'txt' | 'md' | 'html' | 'pdf' | 'docx'

const safeName = (value: string, extension: string): string =>
  `${value.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 120) || 'document'}.${extension}`

export function downloadExport(result: ExportResult): void {
  const body = result.output.kind === 'text' ? result.output.text : result.output.bytes
  const blob = new Blob([body as BlobPart], { type: result.mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = result.filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export interface PagedPreviewResult {
  totalPages: number
  /** Full unscaled width of one rendered page (px). */
  pageWidth: number
  /** Full unscaled height of the stacked pages (px). */
  totalHeight: number
  /** Removes the styles the renderer added to the page. Call it when the preview goes away. */
  cleanup: () => void
}

export interface FigureControlSnapshot {
  label: string
  varName?: string
  valueText: string
  pct: number
  color?: string
  hasDot?: boolean
}

export interface FigureSnapshot {
  dataUrl?: string
  svgMarkup?: string
  title?: string
  caption?: string
  isControlsOnly?: boolean
  controls?: FigureControlSnapshot[]
}

export interface WebExportOptions {
  /** Print the note's headers and footers (PDF and Word). Defaults to true. */
  headerFooter?: boolean
  /** Live rendered figure snapshots keyed by `figureId` (for PDF preview & print). */
  figureSnapshots?: Record<string, FigureSnapshot>
  /** Pre-rendered Mermaid SVG markup keyed by trimmed Mermaid source text. */
  mermaidSvgs?: Record<string, string>
  /** Live note parameter store so `{{expr}}` tokens resolve to their current slider values. */
  noteParams?: NoteParamsStore
}

const EXPORT_LIVE_TOKEN_RE = /\{\{([^{}]{1,300})\}\}/g
const SCRIPT_NUMERIC_ASSIGN_RE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(-?\d+(?:\.\d+)?)\b/

function buildExportParamsStore(documentValue: IncantlyDocument, liveStore?: NoteParamsStore): NoteParamsStore {
  const store = new NoteParamsStore()
  if (liveStore) {
    for (const param of liveStore.getAll()) {
      store.register(param)
    }
  }
  const walk = (nodes: readonly unknown[]) => {
    for (const raw of nodes) {
      if (!raw || typeof raw !== 'object') continue
      const node = raw as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }
      if (node.type === 'figure') {
        const spec = node.attrs?.spec as { script?: unknown } | null | undefined
        const script = typeof spec?.script === 'string' ? spec.script : ''
        const sourceId = typeof node.attrs?.figureId === 'string' ? node.attrs.figureId : 'export'
        if (script) {
          for (const slider of parseSlidersFromScript(script)) {
            store.register({
              name: slider.name,
              value: slider.value,
              min: slider.min,
              max: slider.max,
              step: slider.step,
              color: slider.color,
              sourceId,
            })
          }
          for (const line of script.split('\n')) {
            const match = SCRIPT_NUMERIC_ASSIGN_RE.exec(line)
            if (!match) continue
            const val = Number(match[2])
            if (Number.isFinite(val)) {
              store.register({ name: match[1], value: val, sourceId })
            }
          }
        }
      }
      if (Array.isArray(node.content)) walk(node.content)
    }
  }
  walk(documentValue.content)
  return store
}

function resolveLiveChipsInText(text: string, store: NoteParamsStore): string {
  if (!text.includes('{{')) return text
  return text.replace(EXPORT_LIVE_TOKEN_RE, (full, expr: string) => {
    const evaluated = evaluateLiveExpr(expr, store)
    return evaluated ? evaluated.formatted : full
  })
}

function resolveLiveChipsInNodes<T>(nodes: readonly T[], store: NoteParamsStore): T[] {
  return nodes.map((raw) => {
    if (!raw || typeof raw !== 'object') return raw
    const node = raw as Record<string, unknown>
    if (node.type === 'codeBlock') return raw
    if (node.type === 'text' && typeof node.text === 'string') {
      const nextText = resolveLiveChipsInText(node.text, store)
      return nextText === node.text ? raw : ({ ...node, text: nextText } as T)
    }
    if (Array.isArray(node.content)) {
      return { ...node, content: resolveLiveChipsInNodes(node.content, store) } as T
    }
    return raw
  })
}

function resolveLiveChipsInDocument(documentValue: IncantlyDocument, liveStore?: NoteParamsStore): IncantlyDocument {
  const store = buildExportParamsStore(documentValue, liveStore)
  if (store.getAll().length === 0) return documentValue
  return {
    ...documentValue,
    content: resolveLiveChipsInNodes(documentValue.content, store),
  }
}

/**
 * Captures rendered canvas/SVG snapshots of live Solutus figures in the open note editor
 * so PDF export prints the actual graphs & diagrams instead of placeholder ID boxes.
 */
export function collectLiveFigureSnapshots(editorRoot: HTMLElement | null): Record<string, FigureSnapshot> {
  if (!editorRoot || typeof document === 'undefined') return {}
  const snapshots: Record<string, FigureSnapshot> = {}
  const figureEls = editorRoot.querySelectorAll<HTMLElement>('[data-incantly-figure][data-figure-id]')
  const extractControls = (el: HTMLElement): FigureControlSnapshot[] => {
    const controls: FigureControlSnapshot[] = []
    for (const sliderEl of Array.from(el.querySelectorAll<HTMLElement>('.incantly-figure-view__slider'))) {
      const input = sliderEl.querySelector<HTMLInputElement>('input[type="range"]')
      const titleEl = sliderEl.querySelector<HTMLElement>('.incantly-figure-view__slider-title')
      const nameEl = sliderEl.querySelector<HTMLElement>('.incantly-figure-view__slider-name')
      const labelEl = sliderEl.querySelector<HTMLElement>('.incantly-figure-view__slider-label')
      const valueEl = sliderEl.querySelector<HTMLElement>('.incantly-figure-view__slider-value')
      const hasDot = Boolean(sliderEl.querySelector('.incantly-figure-view__slider-dot'))
      const min = Number(input?.min ?? 0)
      const max = Number(input?.max ?? 1)
      const val = Number(input?.value ?? min)
      const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 50
      const color = sliderEl.style.getPropertyValue('--incantly-slider-color')?.trim() || '#2563eb'
      const titleText = titleEl?.textContent?.trim()
      const varText = nameEl?.textContent?.trim()
      const fallbackLabel = labelEl?.textContent?.trim() || 'Parameter'
      controls.push({
        label: titleText || (varText ? varText.replace(/^\(|\)$/g, '') : fallbackLabel),
        varName: titleText && varText ? varText : undefined,
        valueText: valueEl?.textContent?.trim() || String(val),
        pct,
        color,
        hasDot: hasDot || Boolean(sliderEl.style.getPropertyValue('--incantly-slider-color')?.trim()),
      })
    }
    return controls
  }

  for (const el of figureEls) {
    const figureId = el.getAttribute('data-figure-id')?.trim()
    if (!figureId) continue
    const controls = extractControls(el)
    const isControls = el.getAttribute('data-mode') === 'controls' || el.getAttribute('data-layout') === 'controls'
    if (isControls) {
      snapshots[`${figureId}:controls`] = { isControlsOnly: true, controls }
      if (!snapshots[figureId]) {
        snapshots[figureId] = { isControlsOnly: true, controls }
      }
      continue
    }
    const stage = el.querySelector<HTMLElement>('.incantly-figure-view__stage')
    if (!stage) continue

    const canvas = stage.querySelector('canvas')
    if (canvas) {
      try {
        const dataUrl = canvas.toDataURL('image/png')
        if (dataUrl && dataUrl !== 'data:,') {
          snapshots[figureId] = { dataUrl, controls: controls.length ? controls : undefined }
          continue
        }
      } catch {
        // Fall through to SVG / img check if canvas is tainted
      }
    }

    const svg = stage.querySelector('svg')
    if (svg) {
      const clone = svg.cloneNode(true) as SVGSVGElement
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      const rect = svg.getBoundingClientRect()
      if (!clone.getAttribute('viewBox') && rect.width > 0 && rect.height > 0) {
        clone.setAttribute('viewBox', `0 0 ${Math.round(rect.width)} ${Math.round(rect.height)}`)
      }
      clone.removeAttribute('width')
      clone.removeAttribute('height')
      clone.style.width = '100%'
      clone.style.height = 'auto'
      clone.style.maxHeight = '360px'
      clone.style.display = 'block'
      const svgMarkup = new XMLSerializer().serializeToString(clone)
      snapshots[figureId] = { svgMarkup, controls: controls.length ? controls : undefined }
      continue
    }

    const img = stage.querySelector('img')
    if (img?.src) {
      snapshots[figureId] = { dataUrl: img.src, controls: controls.length ? controls : undefined }
    }
  }
  return snapshots
}

function collectFigureNodes(nodes: IncantlyDocument['content']): Array<{ figureId: string; title?: string; caption?: string; isControls?: boolean }> {
  const result: Array<{ figureId: string; title?: string; caption?: string; isControls?: boolean }> = []
  const walk = (list: readonly unknown[]) => {
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue
      const node = raw as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }
      if (node.type === 'figure' && typeof node.attrs?.figureId === 'string') {
        result.push({
          figureId: node.attrs.figureId,
          title: typeof node.attrs.title === 'string' ? node.attrs.title : undefined,
          caption: typeof node.attrs.caption === 'string' ? node.attrs.caption : undefined,
          isControls: node.attrs.layout === 'controls' || node.attrs.mode === 'controls',
        })
      }
      if (Array.isArray(node.content)) walk(node.content)
    }
  }
  walk(nodes)
  return result
}

/**
 * The export HTML split into its stylesheet and body. The `@page` rule (with the SDK's default
 * title and "page / pages" boxes) is left out: print pages are laid out here, with the note's own
 * headers and footers. Inline & block LaTeX math is hydrated with KaTeX, and live figure snapshots
 * replace placeholder figure cards.
 */
export function printableHtml(documentValue: IncantlyDocument, options: WebExportOptions = {}): { css: string; body: string } {
  const resolvedDocument = resolveLiveChipsInDocument(documentValue, options.noteParams)
  const parsed = new DOMParser().parseFromString(documentToHtml(resolvedDocument), 'text/html')

  // 1. Hydrate inline LaTeX math via KaTeX
  for (const code of Array.from(parsed.querySelectorAll<HTMLElement>('code.math-inline[data-latex]'))) {
    const latex = code.getAttribute('data-latex') ?? code.textContent ?? ''
    if (!latex.trim()) continue
    const span = parsed.createElement('span')
    span.className = 'incantly-export-math-inline'
    span.innerHTML = katex.renderToString(latex, { displayMode: false, throwOnError: false })
    code.replaceWith(span)
  }

  // 2. Hydrate block LaTeX math via KaTeX
  for (const code of Array.from(parsed.querySelectorAll<HTMLElement>('figure.math code[data-latex]'))) {
    const latex = code.getAttribute('data-latex') ?? code.textContent ?? ''
    if (!latex.trim()) continue
    const pre = code.closest('pre') ?? code
    const block = parsed.createElement('div')
    block.className = 'incantly-export-math-block'
    block.innerHTML = katex.renderToString(latex, { displayMode: true, throwOnError: false })
    pre.replaceWith(block)
  }

  // 3. Hydrate figure placeholder cards with live rendered SVG / Canvas snapshots
  const snapshots = options.figureSnapshots
  if (snapshots && Object.keys(snapshots).length > 0) {
    const figureNodes = collectFigureNodes(documentValue.content)
    let nodeCursor = 0
    for (const aside of Array.from(parsed.querySelectorAll<HTMLElement>('aside.attachment'))) {
      const detailText = aside.querySelector('span')?.textContent?.trim() ?? ''
      const titleText = aside.querySelector('strong')?.textContent?.trim() ?? ''
      let matchedId: string | null = null
      let matchedMeta: { figureId: string; title?: string; caption?: string; isControls?: boolean } | undefined

      if (detailText.startsWith('id:fig_')) {
        matchedId = detailText.slice('id:'.length)
        // Advance cursor to match duplicate figureIds (e.g. canvas + controls pair) in document order
        const exactAtCursor = figureNodes[nodeCursor]
        if (exactAtCursor && exactAtCursor.figureId === matchedId) {
          matchedMeta = exactAtCursor
          nodeCursor += 1
        } else {
          matchedMeta = figureNodes.find((entry) => entry.figureId === matchedId)
        }
      } else if (nodeCursor < figureNodes.length) {
        const candidate = figureNodes[nodeCursor]
        const expectedTitle = candidate.title ?? 'Figure'
        const expectedDetail = candidate.caption ?? `id:${candidate.figureId}`
        if (titleText === expectedTitle && detailText === expectedDetail) {
          matchedId = candidate.figureId
          matchedMeta = candidate
          nodeCursor += 1
        }
      }

      if (!matchedId) continue
      const snap = matchedMeta?.isControls
        ? (snapshots[`${matchedId}:controls`] ?? snapshots[matchedId])
        : snapshots[matchedId]
      if (!snap) continue

      const buildControlsGrid = (controls: FigureControlSnapshot[]): HTMLElement => {
        const grid = parsed.createElement('div')
        grid.className = 'incantly-export-controls'
        const cols = controls.length >= 2 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)'
        grid.style.cssText = `display:grid;grid-template-columns:${cols};gap:12px 20px;margin:10px 0 14px;break-inside:avoid;page-break-inside:avoid;`
        for (const ctrl of controls) {
          const accent = ctrl.color || '#2563eb'
          const item = parsed.createElement('div')
          item.style.cssText = 'display:flex;flex-direction:column;gap:6px;min-width:0;'
          const head = parsed.createElement('div')
          head.style.cssText = 'display:flex;align-items:center;gap:6px;font-size:12.5px;line-height:1.3;min-width:0;'
          if (ctrl.hasDot !== false) {
            const dot = parsed.createElement('span')
            dot.style.cssText = `width:8px;height:8px;border-radius:9999px;background:${accent};flex-shrink:0;display:inline-block;`
            head.append(dot)
          }
          const titleSpan = parsed.createElement('span')
          titleSpan.style.cssText = 'font-weight:500;color:#111827;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'
          titleSpan.textContent = ctrl.label
          head.append(titleSpan)
          if (ctrl.varName) {
            const varSpan = parsed.createElement('span')
            varSpan.style.cssText = 'font-weight:500;color:#6b7280;flex-shrink:0;'
            varSpan.textContent = ctrl.varName
            head.append(varSpan)
          }
          const valBadge = parsed.createElement('span')
          valBadge.style.cssText = `display:inline-flex;align-items:center;padding:1px 7px;border-radius:6px;font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;color:#111827;background:color-mix(in srgb, ${accent} 14%, #ffffff);border:1px solid color-mix(in srgb, ${accent} 42%, transparent);flex-shrink:0;`
          valBadge.textContent = ctrl.valueText
          head.append(valBadge)

          const track = parsed.createElement('div')
          track.style.cssText = 'position:relative;height:5px;border-radius:9999px;background:#e5e7eb;margin:4px 0;'
          const fill = parsed.createElement('div')
          fill.style.cssText = `height:100%;border-radius:9999px;width:${ctrl.pct.toFixed(1)}%;background:${accent};`
          const thumb = parsed.createElement('div')
          thumb.style.cssText = `position:absolute;top:50%;left:${ctrl.pct.toFixed(1)}%;transform:translate(-50%,-50%);width:13px;height:13px;border-radius:9999px;background:${accent};border:2px solid #fff;box-shadow:0 1px 2px rgba(0,0,0,0.22);`
          track.append(fill, thumb)
          item.append(head, track)
          grid.append(item)
        }
        return grid
      }

      if (snap.isControlsOnly) {
        if (snap.controls && snap.controls.length > 0) {
          aside.replaceWith(buildControlsGrid(snap.controls))
        } else {
          aside.remove()
        }
        continue
      }

      const fig = parsed.createElement('figure')
      fig.className = 'incantly-export-figure'
      if (snap.dataUrl) {
        const img = parsed.createElement('img')
        img.src = snap.dataUrl
        img.alt = matchedMeta?.title || 'Figure'
        fig.append(img)
      } else if (snap.svgMarkup) {
        const holder = parsed.createElement('div')
        holder.className = 'incantly-export-figure__svg'
        holder.innerHTML = snap.svgMarkup
        fig.append(holder)
      } else {
        continue
      }
      if (snap.controls && snap.controls.length > 0) {
        const inlineControls = buildControlsGrid(snap.controls)
        inlineControls.style.margin = '12px 0 0'
        fig.append(inlineControls)
      }
      aside.replaceWith(fig)
    }
  }

  // 4. Hydrate ```mermaid code blocks with rendered SVG diagrams
  const mermaidSvgs = options.mermaidSvgs
  if (mermaidSvgs && Object.keys(mermaidSvgs).length > 0) {
    for (const code of Array.from(parsed.querySelectorAll<HTMLElement>('pre > code.language-mermaid'))) {
      const source = (code.textContent ?? '').trim()
      const svgMarkup = mermaidSvgs[source]
      if (!svgMarkup) continue
      const pre = code.closest('pre') ?? code
      const fig = parsed.createElement('figure')
      fig.className = 'incantly-export-figure'
      const holder = parsed.createElement('div')
      holder.className = 'incantly-export-figure__svg'
      holder.innerHTML = svgMarkup
      fig.append(holder)
      pre.replaceWith(fig)
    }
  }

  const baseCss = Array.from(parsed.querySelectorAll('style')).map((style) => style.textContent ?? '').join('\n')
    .replace(/@page\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '')
    .replace(/h1\{string-set:[^}]*\}/g, '')
    .replace(/\bbody\{[^}]*\}/g, '')
  const layoutFixCss = `
    .incantly-print-page .incantly-document,
    .incantly-document {
      max-width: none !important;
      width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      color: #111827;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, sans-serif;
    }
    .incantly-export-figure {
      margin: 14px 0 !important;
      padding: 12px 14px;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      background: #ffffff;
      break-inside: avoid;
      page-break-inside: avoid;
      overflow: hidden;
    }
    .incantly-export-figure img {
      display: block;
      width: 100%;
      max-height: 360px;
      height: auto;
      object-fit: contain;
      margin: 0 auto;
    }
    .incantly-export-figure__svg {
      display: flex;
      justify-content: center;
      width: 100%;
    }
    .incantly-export-figure__svg svg {
      max-width: 100%;
      max-height: 360px;
      height: auto;
    }
  `
  return { css: `${baseCss}\n${layoutFixCss}`, body: parsed.body.innerHTML }
}

function chromeBox(lines: HeaderFooterLine[], edge: 'top' | 'bottom', metrics: PageMetrics): HTMLElement {
  const box = document.createElement('div')
  box.className = `incantly-print-chrome incantly-print-chrome--${edge}`
  box.style.cssText = `position:absolute;left:${metrics.margins.left}px;right:${metrics.margins.right}px;${edge}:${edge === 'top' ? metrics.headerDistance : metrics.footerDistance}px;font:10pt/1.4 Inter,ui-sans-serif,system-ui,sans-serif;color:#5b6068;`
  box.append(...headerFooterRowElements(lines))
  return box
}

/**
 * Lay the document out as print pages inside a visible element: the sanitized HTML export is
 * measured at the page's text width, split into pages by the same rule as the editor's Pages view
 * (`planPages`), and each page gets its header and footer by the SDK's first/odd/even rules. The
 * caller owns the element; `printPagedPreview` prints it.
 */
export async function renderPagedPreview(target: HTMLElement, documentValue: IncantlyDocument, options: WebExportOptions = {}): Promise<PagedPreviewResult> {
  let mermaidSvgs = options.mermaidSvgs
  if (!mermaidSvgs) {
    const sources = new Set<string>()
    const walkMermaid = (nodes: readonly unknown[]) => {
      for (const raw of nodes) {
        if (!raw || typeof raw !== 'object') continue
        const node = raw as { type?: string; attrs?: { language?: string }; text?: string; content?: unknown[] }
        if (node.type === 'codeBlock' && node.attrs?.language?.trim().toLowerCase() === 'mermaid' && typeof node.text === 'string' && node.text.trim()) {
          sources.add(node.text.trim())
        }
        if (Array.isArray(node.content)) walkMermaid(node.content)
      }
    }
    walkMermaid(documentValue.content)
    if (sources.size > 0) {
      const rendered: Record<string, string> = {}
      for (const src of sources) {
        const svg = await renderMermaidSvg(src)
        if (svg) rendered[src] = svg
      }
      mermaidSvgs = rendered
    }
  }
  const { css, body } = printableHtml(documentValue, { ...options, mermaidSvgs })
  const metrics = pageMetrics(documentValue.metadata.pageSetup)
  const textWidth = metrics.width - metrics.margins.left - metrics.margins.right
  const style = document.createElement('style')
  style.textContent = css
  const measure = document.createElement('div')
  measure.innerHTML = body
  const flow = measure.querySelector<HTMLElement>('.incantly-document') ?? measure
  flow.style.cssText = `width:${textWidth}px;display:flow-root;`
  measure.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;'
  target.replaceChildren(style, measure)
  await document.fonts?.ready
  await Promise.all(Array.from(flow.querySelectorAll('img')).map((image) => image.complete ? undefined : new Promise<void>((resolve) => { image.onload = image.onerror = () => resolve() })))

  const blocks = Array.from(flow.children) as HTMLElement[]
  const origin = flow.getBoundingClientRect().top
  const extents = blocks.map((block) => {
    const rect = block.getBoundingClientRect()
    return { top: rect.top - origin, bottom: rect.bottom - origin }
  })
  const plan = planPages(extents, metrics.contentHeight)
  const starts = [0, ...plan.breaks.map((item) => item.index), blocks.length]
  const date = new Date().toLocaleDateString('en-CA')
  const pages = Array.from({ length: starts.length - 1 }, (_, index) => {
    const page = document.createElement('section')
    page.className = 'incantly-print-page'
    page.setAttribute('aria-label', `Page ${index + 1}`)
    page.style.cssText = `position:relative;box-sizing:border-box;width:${Math.floor(metrics.width)}px;height:${Math.floor(metrics.height) - 1}px;padding:${metrics.margins.top}px ${metrics.margins.right}px ${metrics.margins.bottom}px ${metrics.margins.left}px;overflow:hidden;background:#fff;`
    const content = document.createElement('div')
    content.className = 'incantly-document'
    content.style.cssText = 'display:flow-root;'
    const own = blocks.slice(starts[index], starts[index + 1])
    // A page's first block starts at the top of its text area, as in the editor.
    if (own[0]) own[0].style.marginTop = '0'
    content.append(...own)
    page.append(content)
    if (options.headerFooter !== false) {
      const header = pageHeaderFooterLines(documentValue.metadata, 'header', index, starts.length - 1, date)
      const footer = pageHeaderFooterLines(documentValue.metadata, 'footer', index, starts.length - 1, date)
      if (header.length) page.append(chromeBox(header, 'top', metrics))
      if (footer.length) page.append(chromeBox(footer, 'bottom', metrics))
    }
    return page
  })
  const sheet = document.createElement('div')
  sheet.className = 'incantly-print-pages'
  // The paper itself keeps its exact size; each sheet is drawn a pixel inside it, so rounding in
  // any browser's print engine never spills a sheet onto a blank extra page.
  sheet.dataset.pageWidth = String(metrics.width)
  sheet.dataset.pageHeight = String(metrics.height)
  sheet.append(...pages)
  target.replaceChildren(style, sheet)
  const pageW = Math.floor(metrics.width)
  const pageH = Math.floor(metrics.height) - 1
  const gapPx = 16
  const totalHeight = pages.length * pageH + Math.max(0, pages.length - 1) * gapPx
  return { totalPages: pages.length, pageWidth: pageW, totalHeight, cleanup: () => target.replaceChildren() }
}

/**
 * Open the system print dialog for a rendered preview, so the user can save it as a PDF. Only the
 * preview's pages print, each on its own sheet of the note's paper size: the element moves to the
 * end of <body> while the dialog is open.
 */
export function printPagedPreview(target: HTMLElement): void {
  const sheet = target.querySelector<HTMLElement>('.incantly-print-pages')
  if (!sheet) return
  const parent = target.parentNode
  const next = target.nextSibling
  const root = document.createElement('div')
  root.className = 'incantly-print-root'
  const page = document.createElement('style')
  page.textContent = `@page{size:${sheet.dataset.pageWidth}px ${sheet.dataset.pageHeight}px;margin:0}`
  document.head.append(page)
  document.body.append(root)
  root.append(target)
  document.documentElement.classList.add('incantly-printing')
  let restored = false
  const restore = () => {
    if (restored) return
    restored = true
    window.removeEventListener('afterprint', restore)
    window.removeEventListener('pointerdown', restore, true)
    window.removeEventListener('keydown', restore, true)
    document.documentElement.classList.remove('incantly-printing')
    parent?.insertBefore(target, next)
    root.remove()
    page.remove()
  }
  // Chrome and Firefox return from print() once the dialog closes; Safari may return while its
  // print sheet is still reading the page. Restore on `afterprint`, or on the next click or key
  // press should a browser never send it.
  window.addEventListener('afterprint', restore)
  try {
    window.print()
  } catch {
    restore()
    return
  }
  if (restored) return
  window.addEventListener('pointerdown', restore, true)
  window.addEventListener('keydown', restore, true)
}

export async function exportDocumentWeb(documentValue: IncantlyDocument, format: WebExportFormat, options: WebExportOptions = {}): Promise<ExportResult> {
  if (format === 'inc') return { format: 'inc', filename: safeName(documentValue.metadata.title, 'inc'), mimeType: 'application/vnd.incantly.document+json', output: { kind: 'text', text: serializeIncantlyDocument(documentValue, { space: 2 }) }, warnings: [] }
  const resolvedDocument = resolveLiveChipsInDocument(documentValue, options.noteParams)
  if (format === 'txt') return exportText(resolvedDocument)
  if (format === 'md') return exportMarkdown(resolvedDocument, { includeMetadata: true })
  if (format === 'html') return { format: 'html', filename: safeName(resolvedDocument.metadata.title, 'html'), mimeType: 'text/html;charset=utf-8', output: { kind: 'text', text: documentToHtml(resolvedDocument) }, warnings: [] }
  if (format === 'pdf') {
    // Side-effect free: the host lays out the pages with renderPagedPreview
    // and opens the system print dialog with printPagedPreview.
    return { format: 'pdf', filename: safeName(resolvedDocument.metadata.title, 'pdf'), mimeType: 'application/pdf', output: { kind: 'bytes', bytes: new Uint8Array() }, warnings: [{ code: 'system-print', message: 'Preview the paginated pages, then use Print / Save as PDF in the system print dialog.' }] }
  }
  documentValue = resolvedDocument
  let docxApi: typeof import('docx')
  try {
    docxApi = await import('docx')
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`DOCX export needs the optional peer dependency "docx" to be installed by the host application. (${reason})`)
  }
  const { AlignmentType, Document, Footer, Header, HeadingLevel, NumberFormat, Packer, PageBreak, PageNumber, Paragraph, TextRun, Table, TableCell, TableRow } = docxApi
  const textRuns = (content: Extract<IncantlyDocument['content'][number], { type: 'paragraph' | 'heading' }>['content']) => content.map((item) => {
    if (item.type === 'inlineMath') return new TextRun({ text: `$${item.latex}$` })
    if (item.type !== 'text') return new TextRun({ break: 1 })
    const marks = new Set(item.marks?.map((mark) => mark.type))
    return new TextRun({ text: item.text, bold: marks.has('bold'), italics: marks.has('italic'), strike: marks.has('strike') })
  })
  const renderNodes = (nodes: IncantlyDocument['content'], depth = 0): InstanceType<typeof Paragraph>[] | Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> => nodes.flatMap((node) => {
    if (node.type === 'pageBreak') return [new Paragraph({ children: [new PageBreak()] })]
    if (node.type === 'codeBlock') return [new Paragraph({ children: [new TextRun({ text: node.text, font: 'Courier New' })] })]
    if (node.type === 'heading') return [new Paragraph({ heading: HeadingLevel[`HEADING_${node.attrs.level}` as keyof typeof HeadingLevel], children: textRuns(node.content) })]
    if (node.type === 'paragraph') return [new Paragraph({ children: textRuns(node.content) })]
    if (node.type === 'bulletList' || node.type === 'orderedList') return node.content.flatMap((item, index) => [new Paragraph({ text: item.content.map((child) => 'content' in child ? child.content.map((inline) => 'text' in inline ? inline.text : '').join('') : '').join(' '), bullet: node.type === 'bulletList' ? { level: depth } : undefined, numbering: node.type === 'orderedList' ? { reference: 'incantly-numbering', level: depth, instance: index } : undefined })])
    if (node.type === 'checklist') return node.content.map((item) => new Paragraph({ text: `${item.attrs.checked ? '☒' : '☐'} ${item.content.map((child) => 'content' in child ? child.content.map((inline) => 'text' in inline ? inline.text : '').join('') : '').join(' ')}` }))
    if (node.type === 'details') return [new Paragraph({ children: [new TextRun({ text: node.attrs.summary || 'Details', bold: true })] }), ...(renderNodes(node.content, depth + 1) as Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>>)]
    if (node.type === 'table') return [new Table({ rows: node.content.map((row) => new TableRow({ children: row.content.map((cell) => new TableCell({ children: renderNodes(cell.content) as InstanceType<typeof Paragraph>[] })) })) })]
    if (node.type === 'mathBlock') return [new Paragraph({ text: node.attrs.latex })]
    if (node.type === 'image' || node.type === 'audio' || node.type === 'fileAttachment' || node.type === 'pdfEmbed') return [new Paragraph({ text: `[${node.type}: ${'assetId' in node.attrs ? node.attrs.assetId : ''}]` })]
    if (node.type === 'figure') return [new Paragraph({ text: `[Figure: ${node.attrs.title ?? node.attrs.caption ?? node.attrs.figureId}]` })]
    if ('content' in node && Array.isArray(node.content)) return renderNodes(node.content as IncantlyDocument['content'], depth + 1)
    return [new Paragraph({ text: `[${node.type}]` })]
  })
  const children = renderNodes(documentValue.content)
  const setup = normalizePageSetup(documentValue.metadata.pageSetup)
  // Word measures in twentieths of a point; sizes are given portrait and turned by `orientation`.
  const twips = (points: number) => Math.round(points * 20)
  const paper = setup.size === 'custom' ? { width: setup.width ?? 612, height: setup.height ?? 792 } : PAGE_PRESETS[setup.size]

  // Headers and footers: Word's default/first/even parts, with live page and page-count fields.
  const section = options.headerFooter === false ? undefined : documentValue.metadata.layout?.defaultSection
  const title = headerFooterDocumentTitle(documentValue)
  const date = new Date().toLocaleDateString('en-CA')
  const alignmentOf = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }
  let numberFormat: string | undefined
  const chromeParagraphs = (value: unknown) => {
    const lines: HeaderFooterParagraphNode[] = normalizeHeaderFooterContent(value).content
    if (!lines.length) return [new Paragraph({})]
    return lines.map((line) => new Paragraph({
      alignment: alignmentOf[line.attrs?.alignment ?? 'left'],
      children: line.content.map((item) => {
        if (item.type === 'field') {
          if (item.field === 'pageNumber' || item.field === 'pageCount') {
            numberFormat ??= item.format
            return new TextRun({ children: [item.field === 'pageNumber' ? PageNumber.CURRENT : PageNumber.TOTAL_PAGES] })
          }
          return new TextRun({ text: item.field === 'documentTitle' ? title : formatHeaderFooterField(item, { pageNumber: 1, date }).text })
        }
        if (item.type === 'inlineMath') return new TextRun({ text: `$${item.latex}$` })
        if (item.type !== 'text') return new TextRun({ break: 1 })
        const marks = new Set(item.marks?.map((mark) => mark.type))
        return new TextRun({ text: item.text, bold: marks.has('bold'), italics: marks.has('italic'), underline: marks.has('underline') ? {} : undefined, strike: marks.has('strike') })
      }),
    }))
  }
  const parts = <T,>(variants: PageHeaderFooterVariants | undefined, make: (children: InstanceType<typeof Paragraph>[]) => T) => {
    if (!variants) return undefined
    const main = variants.odd ?? variants.default
    const result: { default?: T; first?: T; even?: T } = {}
    if (main) result.default = make(chromeParagraphs(main))
    if (variants.first) result.first = make(chromeParagraphs(variants.first))
    if (variants.even ?? (variants.odd && variants.default)) result.even = make(chromeParagraphs(variants.even ?? variants.default))
    return Object.keys(result).length ? result : undefined
  }
  const headers = parts(section?.headers, (children) => new Header({ children }))
  const footers = parts(section?.footers, (children) => new Footer({ children }))
  const formatType = numberFormat === 'lower-roman' ? NumberFormat.LOWER_ROMAN : numberFormat === 'upper-roman' ? NumberFormat.UPPER_ROMAN : NumberFormat.DECIMAL
  const docx = new Document({
    evenAndOddHeaderAndFooters: Boolean(headers?.even ?? footers?.even),
    numbering: { config: [{ reference: 'incantly-numbering', levels: [{ level: 0, format: 'decimal', text: '%1.', alignment: 'left' }] }] },
    sections: [{
      properties: {
        titlePage: Boolean(headers?.first ?? footers?.first),
        page: {
          size: { width: twips(paper.width), height: twips(paper.height), orientation: setup.orientation === 'landscape' ? 'landscape' : 'portrait' },
          margin: { top: twips(setup.margins.top), right: twips(setup.margins.right), bottom: twips(setup.margins.bottom), left: twips(setup.margins.left), header: twips(setup.headerDistance ?? 36), footer: twips(setup.footerDistance ?? 36) },
          pageNumbers: { start: setup.startingPageNumber ?? 1, formatType },
        },
      },
      headers,
      footers,
      children,
    }],
  })
  const blob = await Packer.toBlob(docx)
  return { format: 'docx', filename: safeName(documentValue.metadata.title, 'docx'), mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', output: { kind: 'bytes', bytes: new Uint8Array(await blob.arrayBuffer()) }, warnings: [] }
}
