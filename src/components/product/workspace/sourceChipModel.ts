/** The fields a flashcard or quiz citation can carry. Every one is optional: the two API shapes differ. */
export type ChipCitation = {
  title?: string | null
  kind?: string | null
  page?: unknown
  startMs?: unknown
  headingPath?: readonly string[] | null
  sourceId?: unknown
  noteId?: unknown
  url?: unknown
}

export type SourceChipCopy = {
  /** The chip's short text: title, then where ("p. 4"). */
  label: string
  title: string
  /** Kind of source in plain words: "Your note", "Your file", "Web page". */
  kind: string
  /** Where in it: page, time, heading path. Empty when unknown. */
  where: string[]
  /** What "Open" does. */
  open: { kind: 'note'; noteId: string } | { kind: 'source'; sourceId: string } | { kind: 'web'; url: string } | null
}

const LABEL_MAX = 28

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** "m:ss" (or "h:mm:ss") for a time in a recording. */
export function clockTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

function shorten(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`
}

/** Plain copy for one source chip and its card. */
export function sourceChipCopy(citation: ChipCitation): SourceChipCopy {
  const title = text(citation.title) ?? 'Source'
  const page = count(citation.page)
  const startMs = count(citation.startMs)
  const where = [
    ...(page !== null ? [`Page ${page}`] : []),
    ...(startMs !== null ? [`At ${clockTime(startMs)}`] : []),
    ...(citation.headingPath?.length ? [citation.headingPath.join(' › ')] : []),
  ]
  const noteId = text(citation.noteId)
  const sourceId = text(citation.sourceId)
  const url = text(citation.url)
  const web = citation.kind === 'WEB' || citation.kind === 'web' || (!noteId && !sourceId && url !== null)
  const kind = noteId ? 'Your note' : web ? 'Web page' : 'Your file'
  const open = noteId ? { kind: 'note' as const, noteId } : sourceId ? { kind: 'source' as const, sourceId } : web && url && /^https?:\/\//i.test(url) ? { kind: 'web' as const, url } : null
  const short = page !== null ? `p. ${page}` : startMs !== null ? clockTime(startMs) : null
  return { label: short ? `${shorten(title, LABEL_MAX)} · ${short}` : shorten(title, LABEL_MAX), title, kind, where, open }
}
