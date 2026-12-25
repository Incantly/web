/** A few lines of a note's first page, for its card preview. */
export type PreviewLine = { kind: 'heading' | 'text' | 'item' | 'figure' | 'mermaid'; text: string; figureId?: string }

export const PREVIEW_LINES = 9

const TEXT_TYPES = new Set(['paragraph', 'quote', 'blockquote', 'codeBlock', 'code'])
const FIGURE_TYPES = new Set(['figure', 'incantlyFigure', 'canvasEmbed'])
const ITEM_TYPES = new Set(['listItem', 'taskItem', 'checklistItem', 'bulletListItem', 'orderedListItem'])

type NodeLike = { type?: unknown; text?: unknown; latex?: unknown; content?: unknown; children?: unknown; attrs?: { title?: unknown; caption?: unknown; figureId?: unknown; language?: unknown } }

function kidsOf(node: NodeLike): unknown[] {
  return Array.isArray(node.content) ? node.content : Array.isArray(node.children) ? node.children : []
}

function textOf(node: unknown): string {
  if (!node || typeof node !== 'object') return ''
  const value = node as NodeLike
  if (typeof value.text === 'string') return value.text
  if (typeof value.latex === 'string') return value.latex
  return kidsOf(value).map(textOf).join('')
}

function figureIdOf(node: NodeLike): string | undefined {
  return typeof node.attrs?.figureId === 'string' && node.attrs.figureId ? node.attrs.figureId : undefined
}

/**
 * Reads the first lines of a canonical note document: headings, paragraphs, list items and figures,
 * in order. Unknown shapes give an empty list, so a card falls back to its blank page.
 */
export function previewLines(document: unknown, limit = PREVIEW_LINES): PreviewLine[] {
  const out: PreviewLine[] = []
  const walk = (node: unknown) => {
    if (out.length >= limit || !node || typeof node !== 'object') return
    const value = node as NodeLike
    const type = typeof value.type === 'string' ? value.type : ''
    if (FIGURE_TYPES.has(type)) {
      const attrs = value.attrs
      const title = typeof attrs?.title === 'string' && attrs.title.trim() ? attrs.title.trim() : typeof attrs?.caption === 'string' && attrs.caption.trim() ? attrs.caption.trim() : 'Figure'
      const figureId = figureIdOf(value)
      out.push(figureId ? { kind: 'figure', text: title.slice(0, 80), figureId } : { kind: 'figure', text: title.slice(0, 80) })
      return
    }
    if (type === 'codeBlock' && typeof value.attrs?.language === 'string' && value.attrs.language.trim().toLowerCase() === 'mermaid') {
      const code = textOf(node).trim()
      if (code) out.push({ kind: 'mermaid', text: code })
      return
    }
    if (type === 'heading' || TEXT_TYPES.has(type) || ITEM_TYPES.has(type)) {
      const text = textOf(node).replace(/\s+/g, ' ').trim()
      if (text) out.push({ kind: type === 'heading' ? 'heading' : ITEM_TYPES.has(type) ? 'item' : 'text', text: text.slice(0, 160) })
      return
    }
    for (const kid of kidsOf(value)) walk(kid)
  }
  walk(document)
  return out
}

/** Every figure id in a note, in order: slider panels elsewhere in the note feed the figures shown. */
export function figureIdsOf(document: unknown): string[] {
  const ids: string[] = []
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    const value = node as NodeLike
    const id = typeof value.type === 'string' && FIGURE_TYPES.has(value.type) ? figureIdOf(value) : undefined
    if (id) ids.push(id)
    for (const kid of kidsOf(value)) walk(kid)
  }
  walk(document)
  return [...new Set(ids)]
}

export type FigureSource = { id: string; mode: string; script: string }

/** Drops `# incantly …` header lines: one script is built from several figures. */
function bodyOf(script: string): string {
  return script.split('\n').filter((line) => !/^#\s*incantly\b/i.test(line.trim())).join('\n').trim()
}

/**
 * The lines to draw one figure on its own: the note's slider panels (mode `controls`) first, so the
 * names they define exist, then the figure's own lines.
 */
export function figurePreviewScript(target: FigureSource, all: readonly FigureSource[]): string {
  const prelude = all.filter((figure) => figure.mode === 'controls' && figure.id !== target.id).map((figure) => bodyOf(figure.script)).filter(Boolean)
  return [...prelude, bodyOf(target.script)].join('\n')
}
