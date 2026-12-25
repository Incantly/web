import type { IconName } from '../AppIcon'
import type { Artifact, ArtifactType } from '../../../lib/api/artifacts'
import type { DeckPreferencesInput, DeckScope } from '../../../lib/api/flashcards'
import { DEFAULT_DECK_PREFERENCES, buildDeckPreferences } from './flashcardModel'
import type { SortDirection } from './homeModel'
import type { SpaceRecord } from './model'

/** Study tab columns: name, type, last updated, status, menu. Shared by the header row and every item row. */
export const STUDY_COLUMNS = 'grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_9rem_2.75rem] lg:grid-cols-[minmax(0,1fr)_8rem_9rem_8rem_2.75rem]'

export const STUDY_TYPE_META: Record<ArtifactType, { label: string; icon: IconName }> = {
  ROADMAP: { label: 'Roadmap', icon: 'board' },
  FLASHCARD_DECK: { label: 'Flashcards', icon: 'card' },
  QUIZ: { label: 'Quiz', icon: 'checkCircle' },
  STUDY_GUIDE: { label: 'Study guide', icon: 'journal' },
  LESSON_PLAN: { label: 'Lesson plan', icon: 'clipboard' },
}

/** Unknown types (a newer server) still get a row instead of crashing the table. */
export function studyTypeMeta(type: string): { label: string; icon: IconName } {
  return STUDY_TYPE_META[type as ArtifactType] ?? { label: 'Study item', icon: 'sparkles' }
}

export type StudyStatus = { label: string; tone: 'ready' | 'working' | 'attention' | 'danger' | 'muted' }

/** What the Status column says: a roadmap waiting on the learner's answers reads "Needs answers", not "Making". */
export function studyStatus(artifact: Pick<Artifact, 'status' | 'latestGeneration'>): StudyStatus {
  const state = artifact.latestGeneration?.state as string | undefined
  if (artifact.status === 'GENERATING' && (state === 'AWAITING_CLARIFICATION' || state === 'AWAITING_OUTLINE_APPROVAL')) return { label: 'Needs answers', tone: 'attention' }
  switch (artifact.status) {
    case 'GENERATING': return { label: 'Making', tone: 'working' }
    case 'READY': return { label: 'Ready', tone: 'ready' }
    case 'FAILED': return { label: 'Failed', tone: 'danger' }
    case 'ARCHIVED': return { label: 'Archived', tone: 'muted' }
    default: return { label: String(artifact.status), tone: 'muted' }
  }
}

export type StudySort = 'name' | 'updated'

/** Click a column: the same column flips direction; a new one starts A to Z or newest first. */
export function nextStudySort(current: { by: StudySort; dir: SortDirection }, by: StudySort): { by: StudySort; dir: SortDirection } {
  if (current.by === by) return { by, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { by, dir: by === 'name' ? 'asc' : 'desc' }
}

export function sortStudyItems<T extends Pick<Artifact, 'title' | 'updatedAt'>>(items: readonly T[], by: StudySort, dir: SortDirection): T[] {
  const time = (value: string) => Date.parse(value) || 0
  const ascending = (a: T, b: T) => by === 'name'
    ? (a.title || 'Untitled').localeCompare(b.title || 'Untitled', undefined, { sensitivity: 'base', numeric: true })
    : time(a.updatedAt) - time(b.updatedAt)
  return items.slice().sort((a, b) => (dir === 'asc' ? ascending(a, b) : ascending(b, a)))
}

/** Spaces an item can move to: active ones other than the Space it is in now. */
export function studyMoveTargets<T extends Pick<SpaceRecord, 'id' | 'status'>>(spaces: readonly T[], currentSpaceId: string | null): T[] {
  return spaces.filter((space) => space.status === 'ACTIVE' && space.id !== currentSpaceId)
}

/** What the Make flashcards button covers: one note, or a whole Space. `name` titles the deck. */
export type FlashcardsTarget = { kind: 'NOTE'; noteId: string; name?: string } | { kind: 'SPACE'; spaceId: string; name?: string }

/** Deck titles are capped well under the server's limit; longer names are cut with an ellipsis. */
export const QUICK_DECK_TITLE_MAX = 120

/**
 * The one-press deck request: the target as scope plus the default deck options, titled
 * after the note or Space. Null when the target has no id (nothing to make cards from).
 */
export function quickDeckRequest(target: FlashcardsTarget): { scope: DeckScope; preferences: DeckPreferencesInput } | null {
  const scope: DeckScope | null = target.kind === 'NOTE'
    ? (target.noteId ? { kind: 'NOTE', noteId: target.noteId } : null)
    : (target.spaceId ? { kind: 'SPACE', spaceId: target.spaceId } : null)
  if (!scope) return null
  const name = target.name?.trim() ?? ''
  const full = name ? `${name} flashcards` : ''
  const title = full.length > QUICK_DECK_TITLE_MAX ? `${full.slice(0, QUICK_DECK_TITLE_MAX - 1).trimEnd()}…` : full
  return { scope, preferences: buildDeckPreferences({ ...DEFAULT_DECK_PREFERENCES, title }) }
}

/** Rebuilds a deck generation request from a failed flashcard artifact so the user can retry in one click. */
export function retryDeckRequest(artifact: { title?: unknown; sourceNoteId?: unknown; spaceId?: unknown }): { scope: DeckScope; preferences: DeckPreferencesInput } {
  const noteId = typeof artifact.sourceNoteId === 'string' && artifact.sourceNoteId.trim() ? artifact.sourceNoteId.trim() : null
  const spaceId = typeof artifact.spaceId === 'string' && artifact.spaceId.trim() ? artifact.spaceId.trim() : null
  const scope: DeckScope = noteId
    ? { kind: 'NOTE', noteId }
    : spaceId
      ? { kind: 'SPACE', spaceId }
      : { kind: 'LIBRARY' }
  const rawTitle = typeof artifact.title === 'string' ? artifact.title.trim() : ''
  const title = rawTitle.length > QUICK_DECK_TITLE_MAX ? `${rawTitle.slice(0, QUICK_DECK_TITLE_MAX - 1).trimEnd()}…` : rawTitle
  return { scope, preferences: buildDeckPreferences({ ...DEFAULT_DECK_PREFERENCES, title }) }
}
