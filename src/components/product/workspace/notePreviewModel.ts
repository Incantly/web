/** A few lines of a note's first page, for its card preview. */
export type PreviewLine = { kind: 'heading' | 'text' | 'item' | 'figure'; text: string }

export const PREVIEW_LINES = 9

const TEXT_TYPES = new Set(['paragraph', 'quote', 'blockquote', 'codeBlock', 'code'])
const FIGURE_TYPES = new Set(['figure', 'incantlyFigure', 'canvasEmbed'])
const ITEM_TYPES = new Set(['listItem', 'taskItem', 'checklistItem', 'bulletListItem', 'orderedListItem'])

function textOf(node: unknown): string {
  if (!node || typeof node !== 'object') return ''
  const value = node as { text?: unknown; content?: unknown; children?: unknown; latex?: unknown }
  if (typeof value.text === 'string') return value.text
  if (typeof value.latex === 'string') return value.latex
  const kids = Array.isArray(value.content) ? value.content : Array.isArray(value.children) ? value.children : []
  return kids.map(textOf).join('')
}

/**
 * Reads the first lines of a canonical note document: headings, paragraphs and list items, in order.
 * Unknown shapes give an empty list, so a card falls back to its blank page.
 */
export function previewLines(document: unknown, limit = PREVIEW_LINES): PreviewLine[] {
  const out: PreviewLine[] = []
  const walk = (node: unknown) => {
    if (out.length >= limit || !node || typeof node !== 'object') return
    const value = node as { type?: unknown; content?: unknown; children?: unknown }
    const type = typeof value.type === 'string' ? value.type : ''
    if (FIGURE_TYPES.has(type)) {
      // A live figure has no text: show it as a small figure card with its title.
      const attrs = (node as { attrs?: { title?: unknown; caption?: unknown } }).attrs
      const title = typeof attrs?.title === 'string' && attrs.title.trim() ? attrs.title.trim() : typeof attrs?.caption === 'string' && attrs.caption.trim() ? attrs.caption.trim() : 'Figure'
      out.push({ kind: 'figure', text: title.slice(0, 80) })
      return
    }
    if (type === 'heading' || TEXT_TYPES.has(type) || ITEM_TYPES.has(type)) {
      const text = textOf(node).replace(/\s+/g, ' ').trim()
      if (text) out.push({ kind: type === 'heading' ? 'heading' : ITEM_TYPES.has(type) ? 'item' : 'text', text: text.slice(0, 160) })
      return
    }
    const kids = Array.isArray(value.content) ? value.content : Array.isArray(value.children) ? value.children : []
    for (const kid of kids) walk(kid)
  }
  walk(document)
  return out
}
