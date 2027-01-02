import type { DocumentNode } from '@incantly/canvas-core/document'
import { DOMSerializer, type Schema } from '@tiptap/pm/model'
import type { JSONContent } from '@tiptap/core'
import katex from 'katex'
import { createApp } from '@incantly/sdk'
import { parseSlidersFromScript, resolveFigureMode } from '@/components/product/workspace/figureModel'
import { incantlyBlocksToProseMirror } from './conversion'

/**
 * A read-only preview of canonical blocks a suggestion would add (docs/agent-note-edits.md): drawn
 * with the note's own schema and HTML, so a suggested table, list or quote looks like the real
 * thing, but never inserted into the document. Math is typeset with KaTeX, images load through
 * the note's asset host, and links stay inert until the change is accepted. A block that can't be
 * drawn shows its plain-text fallback instead.
 */

export type PreviewOptions = {
  /** Short-lived URL for an image asset (the note's asset host). */
  resolveImage?: (assetId: string) => Promise<string>
}

function typeset(element: HTMLElement, latex: string, displayMode: boolean) {
  element.textContent = ''
  // KaTeX escapes its input and `trust` stays off; bad TeX shows as red source, never throws.
  katex.render(latex, element, { throwOnError: false, displayMode, output: 'htmlAndMathml' })
}

function imageAssets(json: JSONContent, found: { assetId: string; alt: string }[] = []) {
  if (json.type === 'image') found.push({ assetId: String(json.attrs?.assetId ?? ''), alt: String(json.attrs?.alt ?? '') })
  for (const child of json.content ?? []) imageAssets(child, found)
  return found
}

function figureRefs(
  json: JSONContent,
  found: { figureId: string; title: string; spec: Record<string, unknown> | null }[] = [],
) {
  if (json.type === 'incantlyFigure') {
    const rawSpec = json.attrs?.spec
    found.push({
      figureId: String(json.attrs?.figureId ?? ''),
      title: String(json.attrs?.concept ?? json.attrs?.description ?? 'Interactive figure'),
      spec: rawSpec && typeof rawSpec === 'object' ? (rawSpec as Record<string, unknown>) : null,
    })
  }
  for (const child of json.content ?? []) figureRefs(child, found)
  return found
}

/** Hydrates a proposed figure/simulation live inside the Accept/Decline suggestion preview from inline `attrs.spec` (zero HTTP calls). */
function hydrateFigurePreview(
  figureEl: HTMLElement,
  figureId: string,
  title: string,
  inlineSpec: Record<string, unknown> | null,
) {
  figureEl.classList.add('incantly-figure-view')
  const frame = document.createElement('div')
  frame.className = 'incantly-figure-view__frame'
  frame.style.position = 'relative'
  frame.style.minHeight = '220px'

  const stage = document.createElement('div')
  stage.className = 'incantly-figure-view__stage'
  stage.style.minHeight = '220px'

  const overlay = document.createElement('div')
  overlay.className = 'incantly-figure-view__ai-overlay'
  overlay.innerHTML =
    '<div class="incantly-figure-view__ai-shimmer" aria-hidden="true"></div>' +
    '<span class="incantly-figure-view__ai-pill"><span class="incantly-figure-view__ai-dot" aria-hidden="true"></span>Rendering preview…</span>'

  frame.append(stage, overlay)
  figureEl.append(frame)

  if (!figureId || !inlineSpec || typeof inlineSpec.script !== 'string') return
  Promise.resolve({
    mode: typeof inlineSpec.mode === 'string' ? inlineSpec.mode : 'figure',
    script: inlineSpec.script,
    height: typeof inlineSpec.height === 'number' ? inlineSpec.height : 280,
    axes: typeof inlineSpec.axes === 'boolean' ? inlineSpec.axes : true,
    grid: typeof inlineSpec.grid === 'boolean' ? inlineSpec.grid : true,
  })
    .then((record) => {
      if (!record || !stage.isConnected) return
      const parsedSliders = typeof record.script === 'string' ? parseSlidersFromScript(record.script) : []
      const nonEmptyLines = typeof record.script === 'string'
        ? record.script.split('\n').map((l: string) => l.trim()).filter((l: string) => l && !l.startsWith('#'))
        : []
      const isSliderOnlyScript = parsedSliders.length > 0 && nonEmptyLines.length === parsedSliders.length
      if (record.mode === 'controls' || isSliderOnlyScript) {
        figureEl.dataset.mode = 'controls'
        frame.remove()
        const sliders = parsedSliders
        const list = document.createElement('div')
        list.className = 'incantly-figure-view__sliders'
        for (const slider of sliders) {
          const label = document.createElement('label')
          label.className = 'incantly-figure-view__slider'
          if (slider.color) label.style.setProperty('--incantly-slider-color', slider.color)

          const head = document.createElement('span')
          head.className = 'incantly-figure-view__slider-head'

          const nameWrap = document.createElement('span')
          nameWrap.className = 'incantly-figure-view__slider-label'
          if (slider.color) {
            const dot = document.createElement('span')
            dot.className = 'incantly-figure-view__slider-dot'
            dot.setAttribute('aria-hidden', 'true')
            nameWrap.append(dot)
          }
          if (slider.label) {
            const titleSpan = document.createElement('span')
            titleSpan.className = 'incantly-figure-view__slider-title'
            titleSpan.textContent = slider.label
            if (!slider.label.toLowerCase().includes(`(${slider.name.toLowerCase()})`)) {
              const varSpan = document.createElement('span')
              varSpan.className = 'incantly-figure-view__slider-name'
              varSpan.textContent = `(${slider.name})`
              nameWrap.append(titleSpan, varSpan)
            } else {
              nameWrap.append(titleSpan)
            }
          } else {
            const varSpan = document.createElement('span')
            varSpan.className = 'incantly-figure-view__slider-name'
            varSpan.textContent = slider.name
            nameWrap.append(varSpan)
          }

          const valSpan = document.createElement('span')
          valSpan.className = 'incantly-figure-view__slider-value'
          if (slider.color) valSpan.dataset.colored = 'true'
          valSpan.textContent = String(Number(slider.value.toFixed(3)))

          head.append(nameWrap, valSpan)

          const range = document.createElement('input')
          range.type = 'range'
          range.min = String(slider.min)
          range.max = String(slider.max)
          range.step = String(slider.step)
          range.value = String(slider.value)
          range.disabled = true
          range.className = 'incantly-figure-view__range'

          label.append(head, range)
          list.append(label)
        }
        figureEl.append(list)
        return
      }
      const height = typeof record.height === 'number' ? Math.max(180, Math.min(480, record.height)) : 240
      frame.style.minHeight = `${height}px`
      stage.style.minHeight = `${height}px`
      const mode = resolveFigureMode(record.mode)
      void createApp({
        container: stage,
        mode,
        size: { width: 'fill', height },
        ui: {
          fileFeatures: false,
          menu: false,
          undoRedo: false,
          resetButton: false,
          zoomButtons: false,
          clockBar: true,
        },
      })
        .then((app) => {
          if (!stage.isConnected) {
            app.destroy()
            return
          }
          if (typeof record.script === 'string' && record.script.trim()) {
            try {
              app.run(record.script)
            } catch {
              // Keep shimmer overlay instead of showing raw error text
              return
            }
          }
          app.screen.paint()
          overlay.remove()
        })
        .catch(() => {
          // Suppress raw error text
        })
    })
    .catch(() => {})
}

/** Makes serialized HTML safe and inert to show inside the editor. */
function finish(root: HTMLElement, json: JSONContent, options: PreviewOptions) {
  for (const element of root.querySelectorAll<HTMLElement>('[data-node-id]')) element.removeAttribute('data-node-id')
  for (const element of root.querySelectorAll<HTMLElement>('[contenteditable]')) element.removeAttribute('contenteditable')
  // Not clickable until accepted: keep the text and the address (as a tooltip), drop the href.
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const href = link.getAttribute('href') ?? ''
    link.removeAttribute('href')
    link.removeAttribute('target')
    link.title = `${href} (opens once accepted)`
    link.classList.add('incantly-suggestion-link')
  }
  for (const element of root.querySelectorAll<HTMLElement>('[data-type="block-math"]')) typeset(element, element.dataset.latex ?? '', true)
  for (const element of root.querySelectorAll<HTMLElement>('[data-type="inline-math"]')) typeset(element, element.dataset.latex ?? '', false)
  for (const element of root.querySelectorAll<HTMLElement>('span[data-inline-math]')) typeset(element, element.dataset.inlineMath ?? '', false)
  const images = imageAssets(json)
  root.querySelectorAll<HTMLElement>('figure[data-incantly-node="image"]').forEach((figure, index) => {
    const asset = images[index]
    if (!asset) return
    const image = document.createElement('img')
    image.alt = asset.alt
    image.className = 'incantly-suggestion-image'
    figure.append(image)
    if (!asset.assetId || !options.resolveImage) { figure.textContent = asset.alt || 'Image'; return }
    options.resolveImage(asset.assetId)
      .then((url) => { image.src = url })
      .catch(() => { figure.textContent = asset.alt || 'Image unavailable' })
  })
  const figures = figureRefs(json)
  root.querySelectorAll<HTMLElement>('figure[data-incantly-figure]').forEach((figureEl, index) => {
    const ref = figures[index]
    if (!ref) return
    hydrateFigurePreview(figureEl, ref.figureId, ref.title, ref.spec)
  })
}

/** Renders `blocks` as note HTML, block by block; `texts[i]` stands in for any block that fails. */
export function renderBlocksPreview(schema: Schema, blocks: readonly DocumentNode[], texts: readonly string[], options: PreviewOptions = {}): HTMLElement {
  const root = document.createElement('div')
  root.className = 'incantly-suggestion-preview'
  const serializer = DOMSerializer.fromSchema(schema)
  const fallback = (index: number) => {
    const text = texts[index]
    if (text) root.append(Object.assign(document.createElement('p'), { textContent: text }))
  }
  blocks.forEach((block, index) => {
    try {
      const [json] = incantlyBlocksToProseMirror([block])
      if (!json) return fallback(index)
      const wrapper = document.createElement('div')
      const node = schema.nodeFromJSON(json)
      node.check()
      wrapper.append(serializer.serializeNode(node))
      finish(wrapper, json, options)
      root.append(...wrapper.childNodes)
    } catch {
      fallback(index)
    }
  })
  if (!blocks.length) texts.forEach((_, index) => fallback(index))
  return root
}
