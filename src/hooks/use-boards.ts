'use client'

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'
import { useCurrentUser } from '@/components/product/SessionGate'
import { createFeatureContext, useFeatureContext } from '@/components/product/features/createFeatureContext'
import { apiKind, boardBackTarget, toBoardRecord, toTrashBoardRecord, type BoardRecord, type TrashBoardRecord } from '@/components/product/workspace/boardModel'
import { readAllPages } from '@/components/product/workspace/useSpaces'
import type { ListStatus } from '@/components/product/workspace/views'
import { useNavigation } from '@/hooks/use-navigation'
import { boardsApi, type BoardStatus, type BoardSummaryDto } from '@/lib/api/boards'
import { newIdempotencyKey } from '@/lib/api/idempotency'

export const boardsKey = (userId: string, status: BoardStatus) => ['boards', userId, status] as const

export type BoardsValue = {
  /** Active boards, newest edited first. */
  boards: BoardRecord[]
  status: ListStatus
  /** Trashed boards, newest trashed first. */
  trashed: TrashBoardRecord[]
  trashStatus: ListStatus
  /** Create a board (optionally in a Space) and open it. Ignored while a create is in flight. */
  createBoard: (kind: BoardRecord['kind'], options?: { spaceId?: string | null }) => void
  /** Rename and/or move a board (`spaceId: null` = no Space). */
  updateBoard: (boardId: string, patch: { title?: string; spaceId?: string | null }) => Promise<void>
  /** Move a board to Trash and leave it for its Space or Home. */
  trashBoard: (boardId: string) => Promise<void>
  restoreBoard: (boardId: string) => Promise<void>
  deleteBoardForever: (boardId: string) => Promise<void>
  /** Permanently deletes every trashed board and refreshes the cache. */
  emptyTrashedBoards: () => Promise<void>
  /** The board id a restore or delete is running for, if any. */
  busyId: string | null
  /** The last Trash action failure, if any. */
  actionError: unknown
  clearActionError: () => void
}

export const BoardsContext = createFeatureContext<BoardsValue>('Boards')

const byUpdated = (a: BoardSummaryDto, b: BoardSummaryDto) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)

/** Puts a changed or new board into the cached active list, newest edited first. */
export function upsertBoardSummary(client: QueryClient, userId: string, board: BoardSummaryDto) {
  client.setQueryData<BoardSummaryDto[]>(boardsKey(userId, 'ACTIVE'), (items) => {
    if (!items) return items
    const next = items.some((item) => item.id === board.id) ? items.map((item) => (item.id === board.id ? board : item)) : [board, ...items]
    return next.sort(byUpdated)
  })
}

/** A preview was stored: the listed board shows the picture of `revision` (never an older one). */
export function setBoardThumbnail(client: QueryClient, userId: string, boardId: string, revision: number) {
  client.setQueryData<BoardSummaryDto[]>(boardsKey(userId, 'ACTIVE'), (items) => items?.map((item) =>
    item.id === boardId && (item.thumbnailRevision ?? -1) < revision ? { ...item, thumbnailRevision: revision } : item))
}

/** `/v1/boards`: the boards list, the Trash list and the actions on them. Runs once, in `BoardsProvider`. */
export function useBoardsState(): BoardsValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { navigate, activeBoardId, openBoard } = useNavigation()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<unknown>(null)

  const active = useQuery({
    queryKey: boardsKey(user.id, 'ACTIVE'),
    queryFn: ({ signal }) => readAllPages((cursor) => boardsApi.list({ status: 'ACTIVE', cursor, limit: 100 }, signal)),
    meta: { silentErrors: true },
  })
  const trash = useQuery({
    queryKey: boardsKey(user.id, 'TRASHED'),
    queryFn: ({ signal }) => readAllPages((cursor) => boardsApi.list({ status: 'TRASHED', cursor, limit: 100 }, signal)),
    meta: { silentErrors: true },
  })

  const refresh = useCallback(() => Promise.all([
    client.invalidateQueries({ queryKey: ['boards', user.id] }),
    client.invalidateQueries({ queryKey: ['spaces', user.id] }),
  ]), [client, user.id])

  const upsert = useCallback((board: BoardSummaryDto) => upsertBoardSummary(client, user.id, board), [client, user.id])

  const create = useMutation({
    mutationFn: ({ kind, spaceId, key }: { kind: BoardRecord['kind']; spaceId: string | null; key: string }) => boardsApi.create({ kind: apiKind(kind), spaceId }, key),
    onSuccess: (board) => upsert(board),
  })
  const update = useMutation({
    mutationFn: ({ boardId, patch }: { boardId: string; patch: { title?: string; spaceId?: string | null } }) => boardsApi.update(boardId, patch),
    onSuccess: (board) => { upsert(board); void client.invalidateQueries({ queryKey: ['spaces', user.id] }) },
  })

  const createBoard = useCallback((kind: BoardRecord['kind'], options: { spaceId?: string | null } = {}) => {
    if (create.isPending) return
    create.mutate({ kind, spaceId: options.spaceId ?? null, key: newIdempotencyKey() }, { onSuccess: (board) => openBoard(board.id) })
  }, [create, openBoard])

  const updateBoard = useCallback(async (boardId: string, patch: { title?: string; spaceId?: string | null }) => { await update.mutateAsync({ boardId, patch }) }, [update])

  const trashBoard = useCallback(async (boardId: string) => {
    const spaceId = active.data?.find((item) => item.id === boardId)?.spaceId ?? null
    await boardsApi.trash(boardId)
    client.setQueryData<BoardSummaryDto[]>(boardsKey(user.id, 'ACTIVE'), (items) => items?.filter((item) => item.id !== boardId))
    void refresh()
    if (activeBoardId === boardId) navigate(boardBackTarget(spaceId))
  }, [active.data, client, user.id, refresh, activeBoardId, navigate])

  const act = useCallback(async (boardId: string, run: () => Promise<unknown>) => {
    if (busyId) return
    setBusyId(boardId)
    setActionError(null)
    try { await run(); await refresh() } catch (failure) { setActionError(failure) } finally { setBusyId(null) }
  }, [busyId, refresh])
  const restoreBoard = useCallback((boardId: string) => act(boardId, () => boardsApi.restore(boardId)), [act])
  const deleteBoardForever = useCallback((boardId: string) => act(boardId, () => boardsApi.remove(boardId)), [act])
  const emptyTrashedBoards = useCallback(async () => {
    const items = trash.data ?? []
    if (!items.length || busyId) return
    setBusyId('__all__')
    setActionError(null)
    try {
      for (const item of items) {
        await boardsApi.remove(item.id)
      }
      await refresh()
    } catch (failure) {
      setActionError(failure)
      await refresh()
    } finally {
      setBusyId(null)
    }
  }, [trash.data, busyId, refresh])
  const clearActionError = useCallback(() => setActionError(null), [])

  const boards = useMemo(() => (active.data ?? []).map(toBoardRecord), [active.data])
  const trashed = useMemo(() => (trash.data ?? []).map(toTrashBoardRecord).sort((a, b) => b.trashedAt - a.trashedAt), [trash.data])

  const { isPending: activePending, isError: activeIsError, error: activeError, refetch: refetchActive } = active
  const { isPending: trashPending, isError: trashIsError, error: trashError, refetch: refetchTrash } = trash
  return useMemo<BoardsValue>(() => ({
    boards,
    status: { loading: activePending, error: activeIsError ? activeError : null, retry: () => void refetchActive() },
    trashed,
    trashStatus: { loading: trashPending, error: trashIsError ? trashError : null, retry: () => void refetchTrash() },
    createBoard, updateBoard, trashBoard, restoreBoard, deleteBoardForever, emptyTrashedBoards, busyId, actionError, clearActionError,
  }), [boards, trashed, activePending, activeIsError, activeError, refetchActive, trashPending, trashIsError, trashError, refetchTrash, createBoard, updateBoard, trashBoard, restoreBoard, deleteBoardForever, emptyTrashedBoards, busyId, actionError, clearActionError])
}

/** `/v1/boards`: notebooks and whiteboards, their Trash and the actions on them. Must be used inside `WorkspaceProviders`. */
export function useBoards(): BoardsValue {
  return useFeatureContext(BoardsContext)
}
