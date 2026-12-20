import type { IconName } from '../AppIcon'
import type { NoteRecord, SpaceRecord } from './model'

/** The kinds of work the home page can start or reopen. Boards are not stored yet. */
export type WorkKind = 'note' | 'notebook' | 'whiteboard'

/** One way to start new work from the home page. */
export type StartAction = 'note' | 'notebook' | 'whiteboard' | 'import'

export type StartItem = { action: StartAction; label: string; hint: string; icon: IconName; available: boolean }

/** The start row, in order. Notebook and whiteboard stay off until the board is wired in. */
export const START_ITEMS: readonly StartItem[] = [
  { action: 'note', label: 'New note', hint: 'Type, page by page', icon: 'document', available: true },
  { action: 'notebook', label: 'New notebook', hint: 'Draw on pages you flip', icon: 'journal', available: false },
  { action: 'whiteboard', label: 'New whiteboard', hint: 'One board that never ends', icon: 'board', available: false },
  { action: 'import', label: 'Import', hint: 'A file or a web page', icon: 'import', available: true },
]

export type ContinueFilter = 'all' | 'notes' | 'boards'

export type ContinueItem = { id: string; kind: WorkKind; title: string; updatedAt: number; spaceId: string | null; shared: boolean }

/** Home shows this many of each; "See all" appears only when there are more. */
export const HOME_LIMIT = 3
export const CONTINUE_LIMIT = HOME_LIMIT

export const KIND_LABEL: Record<WorkKind, string> = { note: 'Note', notebook: 'Notebook', whiteboard: 'Whiteboard' }
export const KIND_ICON: Record<WorkKind, IconName> = { note: 'document', notebook: 'journal', whiteboard: 'board' }

function fromNote(note: NoteRecord): ContinueItem {
  return { id: note.id, kind: 'note', title: note.title || 'Untitled note', updatedAt: note.updatedAt, spaceId: note.spaceId, shared: note.shared }
}

/** Recent work for the Continue section, newest first, cut to `limit`. */
export function continueItems(notes: readonly NoteRecord[], filter: ContinueFilter, limit = CONTINUE_LIMIT): ContinueItem[] {
  if (filter === 'boards') return []
  return notes.map(fromNote).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit)
}

/** Tab counts for the Continue section. */
export function continueCounts(notes: readonly NoteRecord[]): Record<ContinueFilter, number> {
  return { all: notes.length, notes: notes.length, boards: 0 }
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

export const HOME_SPACES_LIMIT = HOME_LIMIT

/** "See all" shows only when the full list is longer than what home shows. */
export function showSeeAll(total: number, limit = HOME_LIMIT): boolean {
  return total > limit
}

/** Active Spaces for the side column, most recently changed first. */
export function homeSpaces(spaces: readonly SpaceRecord[], limit = HOME_SPACES_LIMIT): SpaceRecord[] {
  return spaces.filter((space) => space.status === 'ACTIVE').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit)
}
