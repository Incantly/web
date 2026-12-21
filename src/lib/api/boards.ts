import { apiFetch } from './client'
import type { Page } from './types'

export type BoardKind = 'NOTEBOOK' | 'WHITEBOARD'
export type BoardStatus = 'ACTIVE' | 'TRASHED'

/** A board as listed (`GET /v1/boards`). `revision` 0 is an empty board. */
export type BoardSummaryDto = {
  id: string
  kind: BoardKind
  title: string
  spaceId: string | null
  status: BoardStatus
  revision: number
  pageCount: number
  createdAt: string
  updatedAt: string
  trashedAt: string | null
  /** The revision the board's preview picture was made from, or null when it has none. */
  thumbnailRevision: number | null
}

/** `content` is the `.incantly-board` file text, or null when the board was never saved. */
export type BoardDetailDto = BoardSummaryDto & { content: string | null }

export type BoardListParams = { spaceId?: string; kind?: BoardKind; status?: BoardStatus; cursor?: string | null; limit?: number }

const id = (value: string) => encodeURIComponent(value)

/** The board's preview picture (same origin, so the session cookie goes with it); `v` busts the cache per revision. */
export const boardThumbnailUrl = (boardId: string, revision: number) => `/v1/boards/${id(boardId)}/thumbnail?v=${revision}`

/** Thin wrappers over `/v1/boards/*`. `spaceId: 'none'` lists boards with no Space. */
export const boardsApi = {
  async list(params: BoardListParams = {}, signal?: AbortSignal) {
    const query = new URLSearchParams({ limit: String(params.limit ?? 25) })
    if (params.spaceId) query.set('spaceId', params.spaceId)
    if (params.kind) query.set('kind', params.kind)
    if (params.status) query.set('status', params.status)
    if (params.cursor) query.set('cursor', params.cursor)
    return (await apiFetch<Page<BoardSummaryDto>>(`/v1/boards?${query}`, { signal })).data
  },
  async create(body: { kind: BoardKind; title?: string; spaceId?: string | null }, idempotencyKey: string) {
    const { spaceId, ...rest } = body
    return (await apiFetch<BoardSummaryDto>('/v1/boards', { method: 'POST', body: spaceId ? { ...rest, spaceId } : rest, idempotencyKey })).data
  },
  async get(boardId: string, signal?: AbortSignal) {
    return (await apiFetch<BoardDetailDto>(`/v1/boards/${id(boardId)}`, { signal })).data
  },
  /** Saves the whole file (`keepalive` for a save while the page closes). A stale `baseRevision` fails with 409 `BOARD_REVISION_CONFLICT`. */
  async saveContent(boardId: string, baseRevision: number, content: string, keepalive = false) {
    return (await apiFetch<BoardSummaryDto>(`/v1/boards/${id(boardId)}/content`, { method: 'PUT', body: { baseRevision, content }, keepalive, maxAttempts: keepalive ? 1 : undefined })).data
  },
  /**
   * Stores the preview of `revision` (a PNG data URL, at most 300 KB). An older revision than the stored one is ignored;
   * `BOARD_THUMBNAIL_INVALID` (422) or `BOARD_THUMBNAIL_TOO_LARGE` (413) when the picture is refused.
   */
  async saveThumbnail(boardId: string, revision: number, image: string, keepalive = false) {
    await apiFetch<undefined>(`/v1/boards/${id(boardId)}/thumbnail`, { method: 'PUT', body: { revision, image }, keepalive, maxAttempts: keepalive ? 1 : 2 })
  },
  async update(boardId: string, body: { title?: string; spaceId?: string | null }) {
    return (await apiFetch<BoardSummaryDto>(`/v1/boards/${id(boardId)}`, { method: 'PATCH', body })).data
  },
  async trash(boardId: string) {
    return (await apiFetch<BoardSummaryDto>(`/v1/boards/${id(boardId)}/trash`, { method: 'POST' })).data
  },
  async restore(boardId: string) {
    return (await apiFetch<BoardSummaryDto>(`/v1/boards/${id(boardId)}/restore`, { method: 'POST' })).data
  },
  /** Deletes a trashed board for good (`BOARD_NOT_TRASHED` otherwise). */
  async remove(boardId: string) {
    await apiFetch<undefined>(`/v1/boards/${id(boardId)}`, { method: 'DELETE' })
  },
}
