import type { IncantlyDocument } from '@incantly/canvas-core/document'
import type { DocumentOperation } from '@incantly/canvas-core/document'
import { apiFetch } from './client'
import type { Page, Schema } from './types'

export type NoteDto = Schema<'NoteDto'>
export type TrashNoteDto = Schema<'TrashNoteDto'>
export type PurgeTrashInput = { noteIds: string[] } | { all: true }
export type PurgeTrashResult = { purgedCount: number }
export type SharedWithMeItemDto = Schema<'SharedWithMeItemDto'>
export type NoteRevisionDto = Schema<'NoteRevisionDto'>
export type NoteTransactionAck = Schema<'NoteTransactionAckDto'>
/** The checkpoint document is untrusted JSON until it passes the load gate. */
export type NoteCheckpoint = { revision: NoteRevisionDto; document: unknown }

/**
 * A conditional checkpoint read: either the checkpoint (with the ETag to send next time)
 * or a cheap not-modified signal (no body). Narrow with `notModified`.
 */
export type CheckpointRead =
  | { notModified: false; etag: string | null; revision: NoteRevisionDto; document: unknown }
  | { notModified: true; etag: string | null }

/** A note is shared exactly when the backend reports a live-room collaboration on it. */
export function isSharedNote(note: Pick<NoteDto, 'collaboration'> | null | undefined): boolean {
  return note?.collaboration != null
}

export type NoteTransaction = {
  version: 1
  transactionId: string
  clientId: string
  tabSessionId: string
  localSequence: string
  baseRevisionNumber: number
  operations: readonly DocumentOperation[]
}

const id = (value: string) => encodeURIComponent(value)

/** Reads the head checkpoint, with the ETag for a later conditional read. */
async function readCheckpoint(noteId: string, signal?: AbortSignal): Promise<NoteCheckpoint & { etag: string | null }>
/** Re-reads the head only if it changed: sends `If-None-Match` and surfaces 304 as not-modified. */
async function readCheckpoint(noteId: string, signal: AbortSignal | undefined, ifNoneMatch: string): Promise<CheckpointRead>
async function readCheckpoint(noteId: string, signal?: AbortSignal, ifNoneMatch?: string): Promise<(NoteCheckpoint & { etag: string | null }) | CheckpointRead> {
  const response = await apiFetch<NoteCheckpoint>(`/v1/notes/${id(noteId)}/checkpoint`, {
    signal,
    headers: ifNoneMatch ? { 'If-None-Match': ifNoneMatch } : undefined,
  })
  if (response.status === 304) return { notModified: true, etag: response.etag }
  return { ...response.data, notModified: false as const, etag: response.etag }
}

/** Thin wrappers over `/v1/notes/*` (frontend-api-integration.md, "Notes API"). */
export const notesApi = {
  async list(params: { cursor?: string | null; limit?: number } = {}, signal?: AbortSignal) {
    const query = new URLSearchParams({ limit: String(params.limit ?? 25) })
    if (params.cursor) query.set('cursor', params.cursor)
    return (await apiFetch<Page<NoteDto>>(`/v1/notes?${query}`, { signal })).data
  },
  async create(title: string, idempotencyKey: string) {
    return (await apiFetch<NoteDto>('/v1/notes', { method: 'POST', body: { title }, idempotencyKey })).data
  },
  async get(noteId: string, signal?: AbortSignal) {
    return (await apiFetch<NoteDto>(`/v1/notes/${id(noteId)}`, { signal })).data
  },
  checkpoint: readCheckpoint,
  async saveCheckpoint(noteId: string, baseRevisionNumber: number, document: IncantlyDocument) {
    return (await apiFetch<Schema<'NoteRevisionResultDto'>>(`/v1/notes/${id(noteId)}/checkpoint`, { method: 'PUT', body: { baseRevisionNumber, document } })).data
  },
  async transact(noteId: string, transaction: NoteTransaction) {
    return (await apiFetch<NoteTransactionAck>(`/v1/notes/${id(noteId)}/transactions`, { method: 'POST', body: transaction })).data
  },
  async revisions(noteId: string, signal?: AbortSignal) {
    return (await apiFetch<Schema<'NoteRevisionListDto'>>(`/v1/notes/${id(noteId)}/revisions`, { signal })).data.items
  },
  async revision(noteId: string, revisionId: string, signal?: AbortSignal) {
    return (await apiFetch<NoteCheckpoint>(`/v1/notes/${id(noteId)}/revisions/${id(revisionId)}`, { signal })).data
  },
  /**
   * Checkpoints a shared note's live room now (`POST …/checkpoints`, editors only) and returns the
   * head revision, so a selection-based request names a revision that holds the latest text.
   * 409 NOTE_NOT_SHARED on unshared notes; 503 COLLABORATION_BUSY / LIVE_COLLABORATION_UNAVAILABLE are retryable.
   */
  async saveNow(noteId: string) {
    return (await apiFetch<Schema<'SaveNowResultDto'>>(`/v1/notes/${id(noteId)}/checkpoints`, { method: 'POST', body: {} })).data
  },
  async restore(noteId: string, sourceRevisionId: string) {
    return (await apiFetch<Schema<'NoteRevisionResultDto'>>(`/v1/notes/${id(noteId)}/restore`, { method: 'POST', body: { sourceRevisionId } })).data
  },
  /** Owner's trash, newest first (`GET /v1/notes/trash`). Each item carries its own `purgeAt`. */
  async trash(params: { cursor?: string | null; limit?: number } = {}, signal?: AbortSignal) {
    const query = new URLSearchParams({ limit: String(params.limit ?? 25) })
    if (params.cursor) query.set('cursor', params.cursor)
    return (await apiFetch<Page<TrashNoteDto>>(`/v1/notes/trash?${query}`, { signal })).data
  },
  /**
   * Trash restore: `POST /v1/notes/{id}/restore` with no body (200: the live note).
   * A 409 NOTE_NOT_DELETED means it is already live: confirm with `get` instead of retrying.
   */
  async restoreTrash(noteId: string) {
    return (await apiFetch<NoteDto>(`/v1/notes/${id(noteId)}/restore`, { method: 'POST' })).data
  },
  /**
   * Permanently deletes one trashed note asynchronously (`DELETE /v1/notes/trash/{id}`).
   * The note vanishes from Trash immediately while physical cleanup runs in the background.
   */
  async purgeTrashNote(noteId: string) {
    return (await apiFetch<PurgeTrashResult>(`/v1/notes/trash/${id(noteId)}`, { method: 'DELETE' })).data
  },
  /**
   * Permanently deletes selected trashed notes (`{ noteIds }`) or empties Trash (`{ all: true }`)
   * asynchronously (`POST /v1/notes/trash/purge`).
   */
  async purgeTrash(body: PurgeTrashInput) {
    return (await apiFetch<PurgeTrashResult>('/v1/notes/trash/purge', { method: 'POST', body })).data
  },
  /** Notes others shared with the caller, newest first (`GET /v1/notes/shared-with-me`). */
  async sharedWithMe(params: { cursor?: string | null; limit?: number } = {}, signal?: AbortSignal) {
    const query = new URLSearchParams({ limit: String(params.limit ?? 25) })
    if (params.cursor) query.set('cursor', params.cursor)
    return (await apiFetch<Page<SharedWithMeItemDto>>(`/v1/notes/shared-with-me?${query}`, { signal })).data
  },
  async remove(noteId: string) {
    await apiFetch<void>(`/v1/notes/${id(noteId)}`, { method: 'DELETE' })
  },
}
