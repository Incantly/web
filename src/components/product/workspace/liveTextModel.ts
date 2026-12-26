/**
 * Notes can hold live values such as `{{r2}}` or `{{round(100 * d, 1)}}`: the
 * note's figure fills them in as its sliders move. Outside the note there is no
 * figure to read, so study items show them as a named live-value pill instead
 * of raw braces.
 */
export type LiveTextPart = { kind: 'text'; text: string } | { kind: 'live'; name: string }

const LIVE_TOKEN = /\{\{([^{}]{1,300})\}\}/g

export function splitLiveText(text: string): LiveTextPart[] {
  const parts: LiveTextPart[] = []
  let last = 0
  LIVE_TOKEN.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = LIVE_TOKEN.exec(text)) !== null) {
    if (match.index > last) parts.push({ kind: 'text', text: text.slice(last, match.index) })
    const name = match[1].trim()
    parts.push(name ? { kind: 'live', name } : { kind: 'text', text: match[0] })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}

export function hasLiveValues(text: string): boolean {
  LIVE_TOKEN.lastIndex = 0
  return LIVE_TOKEN.test(text)
}

export type MathTextPart =
  | { kind: 'text'; text: string }
  | { kind: 'math'; tex: string; display: boolean }

/**
 * Splits LaTeX math delimiters (`$$...$$`, `\[...\]`, `$...$`, `\(...\)`) out of plain text
 * while leaving escaped `\$` and ordinary currency amounts like `$5 and $10` untouched.
 */
export function splitMathText(text: string): MathTextPart[] {
  if (!text.includes('$') && !text.includes('\\(') && !text.includes('\\[')) {
    return [{ kind: 'text', text }]
  }

  const parts: MathTextPart[] = []
  let plainStart = 0
  let i = 0

  const flushPlain = (end: number) => {
    if (end > plainStart) {
      parts.push({ kind: 'text', text: text.slice(plainStart, end) })
    }
  }

  const isEscaped = (pos: number): boolean => {
    let slashes = 0
    for (let k = pos - 1; k >= 0 && text[k] === '\\'; k -= 1) slashes += 1
    return slashes % 2 === 1
  }

  while (i < text.length) {
    // Display math: $$...$$
    if (text[i] === '$' && text[i + 1] === '$' && !isEscaped(i)) {
      let close = text.indexOf('$$', i + 2)
      while (close !== -1 && isEscaped(close)) {
        close = text.indexOf('$$', close + 2)
      }
      if (close !== -1) {
        const tex = text.slice(i + 2, close).trim()
        if (tex) {
          flushPlain(i)
          parts.push({ kind: 'math', tex, display: true })
          i = close + 2
          plainStart = i
          continue
        }
      }
    }

    // Display math: \[...\]
    if (text[i] === '\\' && text[i + 1] === '[' && !isEscaped(i)) {
      const close = text.indexOf('\\]', i + 2)
      if (close !== -1) {
        const tex = text.slice(i + 2, close).trim()
        if (tex) {
          flushPlain(i)
          parts.push({ kind: 'math', tex, display: true })
          i = close + 2
          plainStart = i
          continue
        }
      }
    }

    // Inline math: \(...\)
    if (text[i] === '\\' && text[i + 1] === '(' && !isEscaped(i)) {
      const close = text.indexOf('\\)', i + 2)
      if (close !== -1) {
        const tex = text.slice(i + 2, close).trim()
        if (tex) {
          flushPlain(i)
          parts.push({ kind: 'math', tex, display: false })
          i = close + 2
          plainStart = i
          continue
        }
      }
    }

    // Inline math: $...$
    if (text[i] === '$' && text[i + 1] !== '$' && !isEscaped(i)) {
      const next = text[i + 1]
      if (next && !/\s/.test(next)) {
        let close = i + 1
        let found = -1
        while (close < text.length) {
          const ch = text[close]
          if (ch === '\n') break
          if (ch === '$' && !isEscaped(close) && text[close + 1] !== '$') {
            const prev = text[close - 1]
            const after = text[close + 1]
            // Avoid pairing currency like "$5 and $10" where the closing "$" precedes a digit.
            if (prev && !/\s/.test(prev) && !(after && /\d/.test(after))) {
              found = close
              break
            }
          }
          close += 1
        }
        if (found !== -1) {
          const tex = text.slice(i + 1, found).trim()
          if (tex) {
            flushPlain(i)
            parts.push({ kind: 'math', tex, display: false })
            i = found + 1
            plainStart = i
            continue
          }
        }
      }
    }

    i += 1
  }

  flushPlain(text.length)
  return parts.length ? parts : [{ kind: 'text', text }]
}
