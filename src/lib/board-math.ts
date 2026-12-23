import katex from 'katex'
import {
  addImage,
  deleteShapes,
  layoutBox,
  patchShapes,
  type Board,
  type ShapeRecord,
} from '@incantly/board'

const LATEX_CMD_RE =
  /\\(frac|sqrt|sum|int|prod|lim|left|right|cdot|times|div|pm|mp|approx|neq|leq|geq|infty|partial|nabla|sin|cos|tan|log|ln|exp|theta|alpha|beta|gamma|delta|epsilon|lambda|mu|omega|phi|psi|pi|sigma|tau|vec|hat|bar|overline|underline|text|mathrm|mathbf|mathbb|begin|end)\b|\\\\|\$\$|\\\[/

export function looksLikeLatexLine(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed) return false
  return LATEX_CMD_RE.test(trimmed)
}

/** Fallback cleaner so raw LaTeX backslashes never appear in plain canvas text. */
export function latexToReadableUnicode(raw: string): string {
  return raw
    .replace(/\$\$/g, '')
    .replace(/\\\[|\\\]/g, '')
    .replace(/\\left\s*/g, '')
    .replace(/\\right\s*/g, '')
    .replace(/\\\\/g, '\n')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\theta\b/g, 'θ')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\gamma\b/g, 'γ')
    .replace(/\\delta\b/g, 'δ')
    .replace(/\\Delta\b/g, 'Δ')
    .replace(/\\lambda\b/g, 'λ')
    .replace(/\\mu\b/g, 'μ')
    .replace(/\\omega\b/g, 'ω')
    .replace(/\\phi\b/g, 'φ')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\sigma\b/g, 'σ')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\times\b/g, '×')
    .replace(/\\pm\b/g, '±')
    .replace(/\\approx\b/g, '≈')
    .replace(/\\neq\b/g, '≠')
    .replace(/\\leq\b/g, '≤')
    .replace(/\\geq\b/g, '≥')
    .replace(/\\(sin|cos|tan|log|ln|exp|lim)\b/g, '$1')
    .replace(/\\text\{([^{}]+)\}/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1')
    .trim()
}

export type BoardContentSegment =
  | { kind: 'text'; text: string }
  | { kind: 'latex'; latex: string }

/**
 * Splits a tutor `write_to_board` payload into plain text segments and LaTeX
 * equation blocks so prose stays editable canvas text while math renders via KaTeX.
 */
export function splitBoardContentSegments(
  content: string,
  format: string,
): BoardContentSegment[] {
  if (format === 'latex') {
    const cleaned = content.trim().replace(/^\$\$|\$\$$/g, '').trim()
    return cleaned ? [{ kind: 'latex', latex: cleaned }] : []
  }

  const lines = content.split('\n')
  const segments: BoardContentSegment[] = []
  let textBuf: string[] = []
  let mathBuf: string[] = []
  let inBlockMath = false

  const flushText = () => {
    const joined = textBuf.join('\n').trim()
    if (joined) segments.push({ kind: 'text', text: latexToReadableUnicode(joined) })
    textBuf = []
  }
  const flushMath = () => {
    const joined = mathBuf.join('\n').trim().replace(/^\$\$|\$\$$/g, '').trim()
    if (joined) segments.push({ kind: 'latex', latex: joined })
    mathBuf = []
  }

  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed === '$$' || trimmed === '\\[' || trimmed === '\\]') {
      if (inBlockMath) {
        flushMath()
        inBlockMath = false
      } else {
        flushText()
        inBlockMath = true
      }
      continue
    }
    if (inBlockMath) {
      mathBuf.push(line)
      continue
    }
    if (looksLikeLatexLine(line)) {
      flushText()
      mathBuf.push(line)
    } else {
      if (mathBuf.length > 0 && !trimmed) {
        flushMath()
      } else if (mathBuf.length > 0) {
        flushMath()
      }
      textBuf.push(line)
    }
  }

  flushMath()
  flushText()
  return segments
}

/**
 * Self-contained KaTeX layout CSS with system math/serif fonts (zero external
 * font URLs so SVG -> Canvas rasterization never taints the canvas).
 */
const INLINE_KATEX_CSS = `
.math-root {
  display: inline-block;
  padding: 14px 20px;
  color: #16181d;
  font-family: "STIX Two Math", "Cambria Math", "Times New Roman", Georgia, serif;
  font-size: 26px;
  line-height: 1.45;
  white-space: nowrap;
}
.katex { font: normal 1em/1.2 "STIX Two Math", "Cambria Math", "Times New Roman", Georgia, serif; text-indent: 0; }
.katex .katex-mathml { display: none; }
.katex .katex-html { display: inline-block; }
.katex .base { position: relative; display: inline-block; white-space: nowrap; width: min-content; }
.katex .strut { display: inline-block; }
.katex .mathnormal { font-style: italic; }
.katex .mord, .katex .mop, .katex .mbin, .katex .mrel, .katex .mopen, .katex .mclose, .katex .mpunct { display: inline-block; }
.katex .mbin { margin: 0 0.22em; }
.katex .mrel { margin: 0 0.28em; }
.katex .mop { margin-right: 0.14em; }
.katex .mfrac { display: inline-block; vertical-align: middle; text-align: center; margin: 0 0.16em; }
.katex .mfrac > span { display: block; }
.katex .mfrac .frac-line { display: block; width: 100%; border-bottom: 1.5px solid #16181d; margin: 2px 0; }
.katex .vlist-t { display: inline-table; table-layout: fixed; border-collapse: collapse; }
.katex .vlist-r { display: table-row; }
.katex .vlist { display: table-cell; vertical-align: bottom; position: relative; }
.katex .vlist > span { display: block; height: 0; position: relative; }
.katex .vlist > span > span { display: inline-block; }
.katex .msupsub { text-align: left; }
.katex .mspace { display: inline-block; }
.katex .sizing { display: inline-block; }
.katex .delimsizing, .katex .delimcenter { display: inline-block; }
.katex .mtable { display: inline-table; border-collapse: collapse; }
.katex .mtable .col-align-r { text-align: right; }
.katex .mtable .col-align-l { text-align: left; }
.katex .mtable .col-align-c { text-align: center; }
.katex .mtable .arraycolsep { display: inline-block; width: 0.35em; }
`

/**
 * Normalizes multi-line LaTeX so both `\\` and newline-separated equations
 * stack cleanly on separate lines in KaTeX.
 */
export function normalizeLatexForDisplay(latex: string): string {
  const cleaned = latex
    .trim()
    .replace(/^\$\$|\$\$$/g, '')
    .replace(/^\\\[|\\\]$/g, '')
    .trim()
  if (!cleaned) return ''
  if (/\\begin\{/.test(cleaned)) return cleaned

  // Split on explicit `\\` or newlines so separate equations never collapse onto one line.
  const rawLines = cleaned
    .split(/\s*\\\\\s*|\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (rawLines.length <= 1) return rawLines[0] ?? cleaned

  const alignedLines = rawLines.map((line) => {
    if (line.includes('&')) return line
    const eqIdx = line.indexOf('=')
    if (eqIdx > 0) return `${line.slice(0, eqIdx)}&=${line.slice(eqIdx + 1)}`
    return `&${line}`
  })
  return `\\begin{aligned}${alignedLines.join(' \\\\ ')}\\end{aligned}`
}

/** Reads the saved LaTeX source from an image shape's metadata, if it is a formula shape. */
export function getLatexMeta(record: unknown): string | null {
  if (!record || typeof record !== 'object') return null
  const meta = (record as { meta?: Record<string, unknown> }).meta
  if (!meta || meta.kind !== 'latex' || typeof meta.source !== 'string') return null
  return meta.source
}

/**
 * Renders a LaTeX expression locally with KaTeX into a crisp 2x transparent PNG
 * (`Uint8Array`) ready for `addImage(...)`. Zero AI tokens used.
 */
export async function renderLatexToPngBytes(latex: string): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null
  const wrapped = normalizeLatexForDisplay(latex)
  if (!wrapped) return null

  const html = katex.renderToString(wrapped, {
    displayMode: true,
    throwOnError: false,
    output: 'html',
  })

  // Measure rendered size in an offscreen container.
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;left:-99999px;top:-99999px;visibility:hidden;pointer-events:none;'
  probe.innerHTML = `<style>${INLINE_KATEX_CSS}</style><div class="math-root">${html}</div>`
  document.body.appendChild(probe)
  const rootEl = probe.querySelector('.math-root') as HTMLElement | null
  const rect = rootEl?.getBoundingClientRect()
  const width = Math.ceil(Math.max(120, Math.min(1400, (rect?.width ?? 320) + 12)))
  const height = Math.ceil(Math.max(56, Math.min(800, (rect?.height ?? 80) + 12)))
  probe.remove()

  const svgMarkup = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`,
    `<foreignObject width="100%" height="100%">`,
    `<div xmlns="http://www.w3.org/1999/xhtml">`,
    `<style>${INLINE_KATEX_CSS}</style>`,
    `<div class="math-root">${html}</div>`,
    `</div>`,
    `</foreignObject>`,
    `</svg>`,
  ].join('')

  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`

  const img = new Image()
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Failed to rasterize KaTeX SVG'))
    img.src = svgUrl
  })

  const dpr = 2
  const canvas = document.createElement('canvas')
  canvas.width = width * dpr
  canvas.height = height * dpr
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.scale(dpr, dpr)
  ctx.drawImage(img, 0, 0, width, height)

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((result) => resolve(result), 'image/png'),
  )
  if (!blob) return null
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * Renders a LaTeX expression to PNG and inserts it as an editable formula image
 * shape (storing `{ kind: 'latex', source }` in `shape.meta`).
 */
export async function insertLatexImage(
  board: Board,
  latex: string,
  at: { x: number; y: number },
): Promise<ShapeRecord | null> {
  const png = await renderLatexToPngBytes(latex)
  if (!png) return null
  const added = addImage(board.core, png, { at })
  if (!added.ok) return null
  const shape = added.value
  board.core.store.change(
    'user',
    (tx) => tx.update(shape.id, { meta: { kind: 'latex', source: latex.trim() } }),
    { history: false },
  )
  board.view?.requestFrame()
  return (board.core.store.get(shape.id) as ShapeRecord | undefined) ?? shape
}

/**
 * Re-renders an existing KaTeX formula image shape in place with updated LaTeX,
 * preserving its top-left position, group membership, and selection state.
 */
export async function replaceLatexImageInPlace(
  board: Board,
  oldId: string,
  nextLatex: string,
): Promise<ShapeRecord | null> {
  const trimmed = nextLatex.trim()
  if (!trimmed) return null
  const existing = board.core.store.get(oldId) as ShapeRecord | undefined
  if (!existing) return null
  const oldBox = layoutBox(board.core, existing)
  const at = oldBox
    ? { x: (oldBox.minX + oldBox.maxX) / 2, y: (oldBox.minY + oldBox.maxY) / 2 }
    : { x: existing.x, y: existing.y }

  const created = await insertLatexImage(board, trimmed, at)
  if (!created) return null

  const wasSelected = board.core.selection.ids.includes(oldId)
  const patch: { x: number; y: number; parent?: string | null } = {
    x: existing.x,
    y: existing.y,
    ...(existing.parent !== undefined ? { parent: existing.parent } : {}),
  }
  patchShapes(board.core, new Map([[created.id, patch]]))
  deleteShapes(board.core, [oldId])
  if (wasSelected) board.core.selection.set([created.id])
  board.view?.requestFrame()
  return (board.core.store.get(created.id) as ShapeRecord | undefined) ?? created
}
