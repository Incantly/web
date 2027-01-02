import { Fragment, Slice, type Node as PMNode, type Schema } from '@tiptap/pm/model'

export type InlineMathSegment =
  | { kind: 'text'; value: string }
  | { kind: 'inlineMath'; latex: string }

const INLINE_MATH_RE =
  /\\\(([\s\S]+?)\\\)|(?<!\\)\$(?!\s)((?:\\\$|[^$\n])+?)(?<!\s)\$/g

const BLOCK_MATH_RE =
  /(?:^|\n)[ \t]*(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])[ \t]*(?=\n|$)/g

/** Returns true when content between `$...$` looks like a genuine math expression rather than currency prose (e.g. "$10 and $20"). */
function looksLikeLatex(raw: string): boolean {
  const s = raw.trim()
  if (!s) return false
  // Currency pair like "$10 and $20" or "$5.00 to $10.00"
  if (/^\d+(?:[.,]\d+)?\s+[a-zA-Z]{2,}/.test(s)) return false
  // Pure number with no operators/letters (e.g. "$50")
  if (/^\d+(?:[.,]\d+)?$/.test(s)) return false
  return true
}

/** Fast pre-check before running regex parsing. */
export function hasLatexDelimiters(text: string): boolean {
  return text.includes('$') || text.includes('\\(') || text.includes('\\[')
}

/** Splits a single line of text into plain text and inlineMath segments. */
export function parseInlineMathSegments(text: string): InlineMathSegment[] {
  const segments: InlineMathSegment[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  INLINE_MATH_RE.lastIndex = 0

  while ((match = INLINE_MATH_RE.exec(text)) !== null) {
    const parenLatex = match[1]
    const dollarLatex = match[2]
    const latex = (parenLatex ?? dollarLatex ?? '').trim()

    // For `$...$`, guard against accidental currency matches.
    if (dollarLatex !== undefined && !looksLikeLatex(dollarLatex)) {
      continue
    }
    if (!latex) continue

    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: text.slice(lastIndex, match.index) })
    }
    segments.push({ kind: 'inlineMath', latex })
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    segments.push({ kind: 'text', value: text.slice(lastIndex) })
  }
  return segments
}

/** Builds a ProseMirror Fragment of text + inlineMath nodes for a single line. */
export function buildInlineMathFragment(text: string, schema: Schema): { fragment: Fragment; hasMath: boolean } {
  const inlineMathType = schema.nodes.inlineMath
  if (!inlineMathType || !hasLatexDelimiters(text)) {
    return { fragment: text ? Fragment.from(schema.text(text)) : Fragment.empty, hasMath: false }
  }
  const segments = parseInlineMathSegments(text)
  const nodes: PMNode[] = []
  let hasMath = false
  for (const seg of segments) {
    if (seg.kind === 'inlineMath') {
      nodes.push(inlineMathType.create({ latex: seg.latex }))
      hasMath = true
    } else if (seg.value) {
      nodes.push(schema.text(seg.value))
    }
  }
  return { fragment: Fragment.fromArray(nodes), hasMath }
}

/**
 * Parses pasted plain text containing `$...$`, `$$...$$`, `\(...\)`, or `\[...\]`
 * into a ProseMirror `Slice` of paragraphs, `inlineMath`, and `blockMath` nodes.
 * Returns `null` if no LaTeX formulas were found so default paste runs untouched.
 */
export function buildPastedMathSlice(rawText: string, schema: Schema): Slice | null {
  const normalized = rawText.replace(/\r\n?/g, '\n')
  if (!hasLatexDelimiters(normalized)) return null

  const paragraphType = schema.nodes.paragraph
  const blockMathType = schema.nodes.blockMath
  if (!paragraphType) return null

  // Single-line paste with no block math: return an inline Slice (openStart=0, openEnd=0)
  // so pasting mid-sentence doesn't split the current paragraph.
  BLOCK_MATH_RE.lastIndex = 0
  const hasBlock = blockMathType ? BLOCK_MATH_RE.test(normalized) : false
  if (!hasBlock && !normalized.includes('\n')) {
    const { fragment, hasMath } = buildInlineMathFragment(normalized, schema)
    if (!hasMath) return null
    return new Slice(fragment, 0, 0)
  }

  const blocks: PMNode[] = []
  let foundMath = false

  const pushTextChunk = (chunk: string) => {
    const lines = chunk.split(/\n+/)
    for (const line of lines) {
      if (!line.trim()) continue
      const { fragment, hasMath } = buildInlineMathFragment(line, schema)
      if (hasMath) foundMath = true
      blocks.push(paragraphType.create(null, fragment))
    }
  }

  if (blockMathType) {
    BLOCK_MATH_RE.lastIndex = 0
    let lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = BLOCK_MATH_RE.exec(normalized)) !== null) {
      const before = normalized.slice(lastIndex, match.index)
      if (before.trim()) pushTextChunk(before)
      const latex = (match[1] ?? match[2] ?? '').trim()
      if (latex) {
        blocks.push(blockMathType.create({ latex }))
        foundMath = true
      }
      lastIndex = match.index + match[0].length
    }
    const tail = normalized.slice(lastIndex)
    if (tail.trim()) pushTextChunk(tail)
  } else {
    pushTextChunk(normalized)
  }

  if (!foundMath || blocks.length === 0) return null
  return new Slice(Fragment.fromArray(blocks), 0, 0)
}
