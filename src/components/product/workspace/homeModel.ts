import type { IconName } from '../AppIcon'
import type { NoteRecord, SpaceRecord } from './model'
import type { BoardRecord } from './boardModel'

/** The kinds of work the home page can start or reopen. */
export type WorkKind = 'note' | 'notebook' | 'whiteboard'

/** One way to start new work from the home page. */
export type StartAction = 'note' | 'notebook' | 'whiteboard' | 'import'

export type StartItem = { action: StartAction; label: string; hint: string; icon: IconName; available: boolean }

/** The start row, in order. */
export const START_ITEMS: readonly StartItem[] = [
  { action: 'note', label: 'New note', hint: 'Type, page by page', icon: 'document', available: true },
  { action: 'notebook', label: 'New notebook', hint: 'Draw on pages you flip', icon: 'journal', available: true },
  { action: 'whiteboard', label: 'New whiteboard', hint: 'One board that never ends', icon: 'board', available: true },
  { action: 'import', label: 'Import', hint: 'A file or a web page', icon: 'import', available: true },
]

export type ContinueFilter = 'all' | 'notes' | 'boards'

export type ContinueItem = { id: string; kind: WorkKind; title: string; updatedAt: number; spaceId: string | null; shared: boolean; thumbnailRevision?: number | null }

/** Home shows this many spaces; Continue shows four recent documents to fill the 4-column grid. */
export const HOME_LIMIT = 3
export const CONTINUE_LIMIT = 4

export const KIND_LABEL: Record<WorkKind, string> = { note: 'Note', notebook: 'Notebook', whiteboard: 'Whiteboard' }
export const KIND_ICON: Record<WorkKind, IconName> = { note: 'document', notebook: 'journal', whiteboard: 'board' }

function fromNote(note: NoteRecord): ContinueItem {
  return { id: note.id, kind: 'note', title: note.title || 'Untitled note', updatedAt: note.updatedAt, spaceId: note.spaceId, shared: note.shared }
}

function fromBoard(board: BoardRecord): ContinueItem {
  return { id: board.id, kind: board.kind, title: board.title.trim() || (board.kind === 'notebook' ? 'Untitled notebook' : 'Untitled whiteboard'), updatedAt: board.updatedAt, spaceId: board.spaceId, shared: false, thumbnailRevision: board.thumbnailRevision }
}

/** Recent work for the Continue section: notes and boards mixed, newest first, cut to `limit`. */
export function continueItems(notes: readonly NoteRecord[], filter: ContinueFilter, limit = CONTINUE_LIMIT, boards: readonly BoardRecord[] = []): ContinueItem[] {
  const items = [...(filter === 'boards' ? [] : notes.map(fromNote)), ...(filter === 'notes' ? [] : boards.map(fromBoard))]
  return items.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit)
}

/** Tab counts for the Continue section. */
export function continueCounts(notes: readonly NoteRecord[], boards: readonly BoardRecord[] = []): Record<ContinueFilter, number> {
  return { all: notes.length + boards.length, notes: notes.length, boards: boards.length }
}

export type SpaceNoteLike = { id: string; title: string; updatedAt: string }

/** Up to four sheets for a Space folder: the home note first, then newest first. */
export function spaceFolderNotes<T extends SpaceNoteLike>(notes: readonly T[], homeNoteId: string | null, limit = 4): T[] {
  return notes.slice().sort((a, b) => (a.id === homeNoteId ? -1 : b.id === homeNoteId ? 1 : Date.parse(b.updatedAt) - Date.parse(a.updatedAt))).slice(0, limit)
}

/** The mono line under a folder's name. */
export function spaceFolderMeta(count: number | null): string {
  if (count === null) return 'Loading…'
  return count === 1 ? '1 note' : `${count} notes`
}

export type SpaceNoteSort = 'updated' | 'created' | 'name'

export const SPACE_NOTE_SORTS: { id: SpaceNoteSort; label: string }[] = [
  { id: 'updated', label: 'Last edited' },
  { id: 'created', label: 'Date created' },
  { id: 'name', label: 'Name' },
]

/**
 * A Space's notes in the chosen order: the home note always first, then newest edited, newest
 * created (older servers without createdAt fall back to last edited) or A to Z.
 */
export type SortDirection = 'asc' | 'desc'

/** Clicking a column header: the same column flips direction; a new one starts A–Z or newest first. */
export function nextSort(current: { by: SpaceNoteSort; dir: SortDirection }, by: SpaceNoteSort): { by: SpaceNoteSort; dir: SortDirection } {
  if (current.by === by) return { by, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { by, dir: by === 'name' ? 'asc' : 'desc' }
}

export function sortSpaceNotes<T extends SpaceNoteLike & { createdAt?: string }>(notes: readonly T[], homeNoteId: string | null, sort: SpaceNoteSort, dir: SortDirection = sort === 'name' ? 'asc' : 'desc'): T[] {
  const time = (value: string | undefined) => (value ? Date.parse(value) || 0 : 0)
  const ascending = (a: T, b: T) => sort === 'name'
    ? (a.title || 'Untitled note').localeCompare(b.title || 'Untitled note', undefined, { sensitivity: 'base', numeric: true })
    : sort === 'created' ? time(a.createdAt ?? a.updatedAt) - time(b.createdAt ?? b.updatedAt)
    : time(a.updatedAt) - time(b.updatedAt)
  const compare = (a: T, b: T) => (dir === 'asc' ? ascending(a, b) : ascending(b, a))
  return notes.slice().sort((a, b) => (a.id === homeNoteId ? -1 : b.id === homeNoteId ? 1 : compare(a, b)))
}

/** A Space's linked sources by name (A–Z) or by when they were linked (newest first by default). */
export function sortSourceLinks<T extends { createdAt: string; source: { title: string } }>(links: readonly T[], by: 'name' | 'created', dir: SortDirection): T[] {
  const ascending = (a: T, b: T) => by === 'name'
    ? a.source.title.localeCompare(b.source.title, undefined, { sensitivity: 'base', numeric: true })
    : (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0)
  return links.slice().sort((a, b) => (dir === 'asc' ? ascending(a, b) : ascending(b, a)))
}

/** A short date for list columns, like "17 Aug 2026". */
export function shortDate(iso: string | undefined): string {
  const time = iso ? Date.parse(iso) : NaN
  return Number.isNaN(time) ? '—' : new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export const HOME_SPACES_LIMIT = HOME_LIMIT

/** "See all" shows only when the full list is longer than what home shows. */
export function showSeeAll(total: number, limit = HOME_LIMIT): boolean {
  return total > limit
}

/** Active Spaces for the side column, most recently changed first. */
export function homeSpaces(spaces: readonly SpaceRecord[], limit = HOME_SPACES_LIMIT): SpaceRecord[] {
  return spaces.filter((space) => space.status === 'ACTIVE').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit)
}
