'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { Board } from '@incantly/board'
import { useCurrentUser } from '@/components/product/SessionGate'
import { AUTOSAVE_DELAY_MS, AUTOSAVE_INITIAL, BOARD_THEME_VARS, THUMBNAIL_SIZE, autosaveReducer, boardSettings, newEndlessPageIds, newPlainPageIds, pagesToFix, saveStatusLabel, thumbnailWait, toBoardRecord, type AutosavePhase, type BoardRecord } from '@/components/product/workspace/boardModel'
import { setBoardThumbnail, upsertBoardSummary } from '@/hooks/use-boards'
import { boardsApi, type BoardDetailDto } from '@/lib/api/boards'
import { apiErrorMessage, isApiError, NETWORK_ERROR } from '@/lib/api/errors'
import { registerBoardEraserStyle, wrapEraserTool } from '@/lib/board-eraser-style'

export const boardKey = (boardId: string) => ['board', boardId] as const

export type BoardEditor = {
  /** The board's metadata once loaded. */
  board: BoardRecord | null
  loading: boolean
  /** The load failure, if any (`BOARD_NOT_FOUND` included). */
  loadError: unknown
  notFound: boolean
  retryLoad: () => void
  /** Callback ref: the element the board fills. */
  mountOn: (element: HTMLDivElement | null) => void
  /** The board could not be shown (bad file or no drawing context). */
  mountError: string | null
  savePhase: AutosavePhase
  saveLabel: string
  /** A save the server refused for a reason other than a conflict or the network (too large, invalid). */
  saveError: string | null
  /** After a conflict: drop local edits and load the server's copy. */
  reload: () => void
  /** The mounted SDK board, for the screen's own toolbar and menus; null until it is on screen. */
  instance: Board | null
}

/**
 * One board's screen: load (`GET /v1/boards/:id`), mount the SDK board in the content box, and autosave
 * (`PUT /v1/boards/:id/content`, 1.5 s after the last change, one more queued if edits land during a save).
 * A 409 stops saving until the user reloads. After a save, a picture of the first page goes to
 * `PUT /v1/boards/:id/thumbnail` for the board's tile (best effort, at most once per 10 s, skipped when unchanged).
 * No shared state, so no provider.
 */
export function useBoardEditor(boardId: string): BoardEditor {
  const user = useCurrentUser()
  const client = useQueryClient()
  const detail = useQuery({ queryKey: boardKey(boardId), queryFn: ({ signal }) => boardsApi.get(boardId, signal), staleTime: Infinity, gcTime: 0, retry: false, meta: { silentErrors: true } })
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [mountError, setMountError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [autosave, dispatch] = useReducer(autosaveReducer, AUTOSAVE_INITIAL)
  const boardRef = useRef<Board | null>(null)
  const [instance, setInstance] = useState<Board | null>(null)
  const revisionRef = useRef(0)
  const revisionBoardRef = useRef<string | null>(null)
  const phaseRef = useRef<AutosavePhase>('idle')
  // The preview: when one was last sent, its picture, the revision waiting for the next slot, and that slot's timer.
  const thumbRef = useRef<{ sentAt: number | null; image: string | null; waiting: number | null; timer: number | undefined }>({ sentAt: null, image: null, waiting: null, timer: undefined })
  useEffect(() => { phaseRef.current = autosave.phase }, [autosave.phase])

  const loaded: BoardDetailDto | undefined = detail.data

  /** Sends the first page's picture for `revision`, unless it is the picture sent last. Never fails the save. */
  const sendThumbnail = useCallback((revision: number, keepalive = false) => {
    const board = boardRef.current
    const thumb = thumbRef.current
    const first = board?.core.pages.list()[0]
    if (!board || !first) return
    const picture = board.picture(first.id, THUMBNAIL_SIZE)
    if (!picture.ok || picture.value === thumb.image) return
    thumb.sentAt = Date.now()
    thumb.image = picture.value
    void boardsApi.saveThumbnail(boardId, revision, picture.value, keepalive)
      .then(() => setBoardThumbnail(client, user.id, boardId, revision))
      .catch(() => { if (thumb.image === picture.value) thumb.image = null })
  }, [boardId, client, user.id])

  /** After a save: send now, or once the 10 s since the last one are up (with the newest revision by then). */
  const queueThumbnail = useCallback((revision: number) => {
    const thumb = thumbRef.current
    thumb.waiting = revision
    if (thumb.timer !== undefined) return
    thumb.timer = window.setTimeout(() => {
      thumb.timer = undefined
      const waiting = thumb.waiting
      thumb.waiting = null
      if (waiting !== null) sendThumbnail(waiting)
    }, thumbnailWait(thumb.sentAt, Date.now()))
  }, [sendThumbnail])

  // Mount once per loaded copy (a reload fetches a new copy and mounts again). The SDK is imported here, on the client only.
  useEffect(() => {
    if (!container || !loaded) return
    let disposed = false
    let stop: (() => void) | undefined
    const thumb = thumbRef.current
    if (revisionBoardRef.current !== boardId) {
      revisionBoardRef.current = boardId
      revisionRef.current = loaded.revision
    } else {
      revisionRef.current = Math.max(revisionRef.current, loaded.revision)
    }
    const kind = toBoardRecord(loaded).kind
    const settings = boardSettings(kind)
    void import('@incantly/board').then(({ createBoard, defaultTools, eraserTool }) => {
      if (disposed) return
      const eraserCapture = wrapEraserTool(eraserTool)
      const made = createBoard({
        container,
        ...(loaded.content ? { document: loaded.content } : {}),
        // The board's agent is not wired in yet: no Ask tool.
        tools: defaultTools.without('ask').with(eraserCapture.tool),
        // The screen draws its own toolbar, pages, style panel and settings menu.
        toolbar: { position: 'none' },
        // A whiteboard is one endless page: no page-size choice in the SDK's bars.
        ui: { pages: false, zoom: false, mainMenu: false, layouts: settings.pages, styleBar: false, selectionBar: false },
        theme: { base: 'light', vars: BOARD_THEME_VARS },
        onError: () => { /* bad options and render errors are the SDK's to show; the board keeps working */ },
      })
      if (!made.ok) { setMountError(made.message); return }
      const board = made.value
      registerBoardEraserStyle(board, eraserCapture.getEraserStyle())
      boardRef.current = board
      setInstance(board)
      const { core } = board
      // A new board starts on the kind's paper; on a notebook, every page added later does too.
      if (!loaded.content) for (const page of core.pages.list()) core.pages.setBackground(page.id, settings.background, 'host')
      // Every board takes its kind's look: a whiteboard is plain white, a notebook is A4 sheets (older boards are moved over once).
      const fix = pagesToFix(kind, core.pages.list())
      for (const id of fix.paper) core.pages.setBackground(id, 'none', 'host')
      for (const id of fix.layout) core.pages.setLayout(id, settings.layout, 'host')
      if (loaded.content && (fix.paper.length || fix.layout.length)) dispatch('CHANGE')
      stop = core.store.on((diff) => {
        if (diff.origin === 'remote') return
        if (kind === 'notebook') {
          const plain = newPlainPageIds(diff.added as readonly { id: string; background?: string }[])
          // Changed after this transaction ends, never inside the listener.
          if (plain.length) queueMicrotask(() => { for (const id of plain) core.pages.setBackground(id, settings.background, 'host') })
          const endless = newEndlessPageIds(diff.added as readonly { id: string; layout?: string }[])
          if (endless.length) queueMicrotask(() => { for (const id of endless) core.pages.setLayout(id, settings.layout, 'host') })
        }
        // Camera, selection and pictures are not undo steps, and not worth a save of their own.
        if (diff.history) dispatch('CHANGE')
      })
      // A new board is saved once, so its paper is kept even with no strokes yet.
      if (!loaded.content) dispatch('CHANGE')
    }).catch(() => { if (!disposed) setMountError('The board could not be shown.') })
    return () => {
      disposed = true
      stop?.()
      // Leaving with unsent edits: one best-effort save before the board goes.
      const board = boardRef.current
      if (board && (phaseRef.current === 'dirty' || phaseRef.current === 'offline')) {
        const file = board.save()
        if (file.ok) {
          void boardsApi
            .saveContent(boardId, revisionRef.current, file.value, true)
            .then((summary) => {
              revisionRef.current = Math.max(revisionRef.current, summary.revision)
              upsertBoardSummary(client, user.id, summary)
            })
            .catch(() => {})
        }
      }
      // A preview still waiting for its slot goes now, while the board can still draw it.
      window.clearTimeout(thumb.timer)
      thumb.timer = undefined
      if (thumb.waiting !== null) sendThumbnail(thumb.waiting, true)
      thumb.waiting = null
      board?.dispose()
      boardRef.current = null
      setInstance(null)
    }
  }, [container, loaded, boardId, sendThumbnail])

  const save = useCallback(async (keepalive = false) => {
    const board = boardRef.current
    if (!board) return
    const file = board.save()
    if (!file.ok) { setSaveError(file.message); return }
    dispatch('SAVE_START')
    try {
      const summary = await boardsApi.saveContent(boardId, revisionRef.current, file.value, keepalive)
      revisionRef.current = Math.max(revisionRef.current, summary.revision)
      upsertBoardSummary(client, user.id, summary)
      setSaveError(null)
      dispatch('SAVE_OK')
      queueThumbnail(summary.revision)
    } catch (failure) {
      if (isApiError(failure, 'BOARD_REVISION_CONFLICT')) { dispatch('CONFLICT'); return }
      if (!isApiError(failure, NETWORK_ERROR) && isApiError(failure)) setSaveError(apiErrorMessage(failure))
      dispatch('SAVE_FAILED')
    }
  }, [boardId, client, user.id, queueThumbnail])

  // Debounce: 1.5 s after the board becomes dirty (again after a queued save), send it.
  useEffect(() => {
    if (autosave.phase !== 'dirty') return
    const timer = window.setTimeout(() => void save(), AUTOSAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [autosave.phase, autosave.queued, save])

  // Offline: retry when the connection returns. Leaving the page: best-effort save of unsent edits.
  useEffect(() => {
    const online = () => { if (phaseRef.current === 'offline') dispatch('RETRY') }
    const leave = () => { if (phaseRef.current === 'dirty' || phaseRef.current === 'offline') void save(true) }
    window.addEventListener('online', online)
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('online', online)
      window.removeEventListener('pagehide', leave)
    }
  }, [save])

  const reload = useCallback(() => {
    setMountError(null)
    setSaveError(null)
    revisionBoardRef.current = null
    dispatch('RELOAD')
    void detail.refetch()
  }, [detail])

  const mountOn = useCallback((element: HTMLDivElement | null) => setContainer(element), [])
  const listed = loaded ? toBoardRecord(loaded) : null

  return {
    board: listed,
    loading: detail.isPending,
    loadError: detail.isError ? detail.error : null,
    notFound: isApiError(detail.error, 'BOARD_NOT_FOUND'),
    retryLoad: () => void detail.refetch(),
    mountOn,
    mountError,
    savePhase: autosave.phase,
    saveLabel: saveStatusLabel(autosave.phase),
    saveError,
    reload,
    instance,
  }
}
