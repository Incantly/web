import type { BoardKind, BoardSummaryDto } from '../../../lib/api/boards'
import type { WorkKind } from './homeModel'
import type { WorkspaceView } from './model'

/** A board as the workspace lists it. */
export type BoardRecord = {
  id: string
  kind: WorkKind & ('notebook' | 'whiteboard')
  title: string
  spaceId: string | null
  updatedAt: number
  createdAt: number
  revision: number
  pageCount: number
  /** The revision of its preview picture, or null when it has none yet. */
  thumbnailRevision: number | null
}

export type TrashBoardRecord = BoardRecord & { trashedAt: number }

export function toBoardRecord(board: BoardSummaryDto): BoardRecord {
  return {
    id: board.id,
    kind: board.kind === 'NOTEBOOK' ? 'notebook' : 'whiteboard',
    title: board.title,
    spaceId: board.spaceId,
    updatedAt: Date.parse(board.updatedAt) || 0,
    createdAt: Date.parse(board.createdAt) || 0,
    revision: board.revision,
    pageCount: board.pageCount,
    thumbnailRevision: board.thumbnailRevision ?? null,
  }
}

export function toTrashBoardRecord(board: BoardSummaryDto): TrashBoardRecord {
  return { ...toBoardRecord(board), trashedAt: Date.parse(board.trashedAt ?? '') || 0 }
}

export const apiKind = (kind: BoardRecord['kind']): BoardKind => (kind === 'notebook' ? 'NOTEBOOK' : 'WHITEBOARD')

export const DEFAULT_BOARD_TITLE: Record<BoardRecord['kind'], string> = { notebook: 'Untitled notebook', whiteboard: 'Untitled whiteboard' }

/** The kind as a noun in copy ("this notebook"). */
export const KIND_NOUN: Record<BoardRecord['kind'], string> = { notebook: 'notebook', whiteboard: 'whiteboard' }

export function boardLabel(title: string, kind: BoardRecord['kind']): string {
  return title.trim() || DEFAULT_BOARD_TITLE[kind]
}

/** What differs between the two kinds: a notebook flips pages on lines paper; a whiteboard is one page of dots. */
/** A notebook is A4 sheets on lined paper; a whiteboard is one endless, plain white page. */
export function boardSettings(kind: BoardRecord['kind']) {
  return kind === 'notebook'
    ? { pages: true, background: 'lines' as const, layout: 'a4' as const }
    : { pages: false, background: 'none' as const, layout: 'infinite' as const }
}

/** The pages that are not on the kind's look yet: a whiteboard page with paper, or an endless notebook page. */
export function pagesToFix(kind: BoardRecord['kind'], pages: readonly { id: string; background?: string; layout?: string }[]): { paper: string[]; layout: string[] } {
  return {
    paper: kind === 'whiteboard' ? pages.filter((page) => (page.background ?? 'none') !== 'none').map((page) => page.id) : [],
    layout: kind === 'notebook' ? pages.filter((page) => (page.layout ?? 'infinite') === 'infinite').map((page) => page.id) : [],
  }
}

/** `BoardPage` just needs the fields it reads, so tests need no SDK. */
export type PageLike = { id: string; background: string }

/** A diff entry that is a new page still on the SDK's default paper (`none`), for a notebook to put on lines. */
export function newPlainPageIds(added: readonly { id: string; background?: string }[]): string[] {
  return added.filter((record) => record.id.startsWith('page:') && record.background === 'none').map((record) => record.id)
}

/** A diff entry that is a new page still endless, for a notebook to put on A4 sheets. */
export function newEndlessPageIds(added: readonly { id: string; layout?: string }[]): string[] {
  return added.filter((record) => record.id.startsWith('page:') && (record.layout ?? 'infinite') === 'infinite').map((record) => record.id)
}

/** The theme variables for the board, from the app's semantic tokens (resolved by the browser). */
export const BOARD_THEME_VARS: Readonly<Record<string, string>> = {
  '--ib-bg': 'var(--ui-canvas)',
  '--ib-fg': 'var(--ui-text-subtle)',
  '--ib-panel': 'var(--ui-surface-raised)',
  '--ib-border': 'var(--ui-border)',
  '--ib-hover': 'var(--ui-surface)',
  '--ib-muted': 'var(--ui-text-muted)',
  '--ib-font': 'inherit',
}

export const AUTOSAVE_DELAY_MS = 1500

/** A board's preview: its first page at this size, sent at most once per `THUMBNAIL_INTERVAL_MS`. */
export const THUMBNAIL_SIZE = { width: 480, height: 300 } as const
export const THUMBNAIL_INTERVAL_MS = 10_000

/** How long to wait before the next preview may be sent: 0 when one may go now. */
export function thumbnailWait(lastSentAt: number | null, now: number, interval = THUMBNAIL_INTERVAL_MS): number {
  return lastSentAt === null ? 0 : Math.max(0, lastSentAt + interval - now)
}

/**
 * Autosave state, one field plus a transition table.
 * idle: nothing to save. dirty: edits waiting for the debounce. saving: a PUT is in flight (`queued`: more edits
 * arrived meanwhile, so one more save follows). offline: the last save could not reach the server; edits stay local
 * and the next change or online event retries. conflict: the server has another revision; saving stops until reload.
 */
export type AutosavePhase = 'idle' | 'dirty' | 'saving' | 'offline' | 'conflict'
export type AutosaveState = { phase: AutosavePhase; queued: boolean }
export type AutosaveEvent = 'CHANGE' | 'SAVE_START' | 'SAVE_OK' | 'SAVE_FAILED' | 'CONFLICT' | 'RETRY' | 'RELOAD'

export const AUTOSAVE_INITIAL: AutosaveState = { phase: 'idle', queued: false }

const AUTOSAVE_MACHINE: Record<AutosavePhase, Partial<Record<AutosaveEvent, (state: AutosaveState) => AutosaveState>>> = {
  idle: { CHANGE: () => ({ phase: 'dirty', queued: false }) },
  dirty: { CHANGE: (s) => s, SAVE_START: () => ({ phase: 'saving', queued: false }) },
  saving: {
    CHANGE: () => ({ phase: 'saving', queued: true }),
    SAVE_OK: (s) => (s.queued ? { phase: 'dirty', queued: false } : { phase: 'idle', queued: false }),
    SAVE_FAILED: () => ({ phase: 'offline', queued: false }),
    CONFLICT: () => ({ phase: 'conflict', queued: false }),
  },
  offline: { CHANGE: () => ({ phase: 'dirty', queued: false }), RETRY: () => ({ phase: 'dirty', queued: false }) },
  conflict: {},
}

export function autosaveReducer(state: AutosaveState, event: AutosaveEvent): AutosaveState {
  // A reload drops local edits for the server's copy, from any state.
  if (event === 'RELOAD') return AUTOSAVE_INITIAL
  return AUTOSAVE_MACHINE[state.phase][event]?.(state) ?? state
}

export function saveStatusLabel(phase: AutosavePhase): string {
  switch (phase) {
    case 'idle': return 'Saved'
    case 'dirty':
    case 'saving': return 'Saving…'
    case 'offline': return 'Offline, will save'
    case 'conflict': return 'This board changed somewhere else'
  }
}

/** Boards newest edited first, optionally only one Space's. */
export function boardsInSpace(boards: readonly BoardRecord[], spaceId: string): BoardRecord[] {
  return boards.filter((board) => board.spaceId === spaceId).sort((a, b) => b.updatedAt - a.updatedAt)
}

/** A board as a row of a Space's Notes table, sortable with the notes (`sortSpaceNotes` reads ISO dates). */
export type BoardRow = { id: string; title: string; updatedAt: string; createdAt: string; board: BoardRecord }

export function boardRows(boards: readonly BoardRecord[], spaceId: string): BoardRow[] {
  return boardsInSpace(boards, spaceId).map((board) => ({ id: board.id, title: boardLabel(board.title, board.kind), updatedAt: new Date(board.updatedAt).toISOString(), createdAt: new Date(board.createdAt).toISOString(), board }))
}

/** Where leaving a board goes: its Space, else Home. */
export const boardBackTarget = (spaceId: string | null | undefined): WorkspaceView => (spaceId ? `space:${spaceId}` : 'home')
