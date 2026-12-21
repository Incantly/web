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
