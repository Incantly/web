'use client'

import { useCallback, useEffect, useReducer, useState } from 'react'
import type { Board } from '@incantly/board'
import { boardFileName, describeKey, keyPressOf, pageSwitch, splitToolbar, withKey, type BoardActionId, type OverflowEntry, type PageSizeId, type PageSwitch, type PaperId, type ToolLike, type ZoomAction } from '@/components/product/workspace/boardToolbarModel'

export type BoardControls = {
  /** False until the board is on screen; the controls draw nothing useful before. */
  ready: boolean
  /** The chosen tool's id. */
  tool: string
  bar: ToolLike[]
  /** A tool chosen from the "···" menu, shown on the bar while it is chosen. */
  picked: ToolLike | null
  overflow: OverflowEntry[]
  canUndo: boolean
  canRedo: boolean
  /** The current page's paper and size. */
  paper: PaperId
  pageSize: PageSizeId
  pages: { id: string; name: string }[]
  page: PageSwitch
  /** A tooltip with the tool's or action's first key. */
  hint: (id: string, label: string) => string
  /** The tool's or action's first key in words, or undefined. */
  keyOf: (id: string) => string | undefined
  /** The last action the board refused (a file that is not an image, nothing to fix). */
  notice: string | null
  setTool: (id: string, fromPointer?: boolean) => void
  runAction: (id: BoardActionId, mode?: string) => void
  insertImage: (file: File) => void
  /** `fromPointer`: a mouse or touch press, so the keys go back to the board after it. */
  undo: (fromPointer?: boolean) => void
  redo: (fromPointer?: boolean) => void
  zoom: (action: ZoomAction) => void
  setPaper: (paper: PaperId) => void
  setPageSize: (size: PageSizeId) => void
  addPage: () => void
  addSheet: () => void
  goToPage: (id: string) => void
  stepPage: (direction: 1 | -1) => void
  /** These act on page `id`, or the current page. */
  renamePage: (name: string, id?: string) => void
  duplicatePage: (id?: string) => void
  deletePage: (id?: string) => void
  download: (title: string) => void
}

/**
 * The board screen's own toolbar and settings over one mounted SDK board: the chosen tool, undo and redo, the page and
 * its paper, and every action, each run through the SDK's public API (`setTool`, `view.*`, `core.pages`, `core.history`,
 * and zoom through the board's own key map). No shared state, so no provider.
 */
export function useBoardControls(board: Board | null): BoardControls {
  // The SDK owns the state; any change it reports bumps this, and the values below are read fresh.
  const [, bump] = useReducer((n: number) => n + 1, 0)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!board) return
    let live = true
    const changed = () => { if (live) bump() }
    // onTool has no way to stop listening; the flag keeps a disposed board quiet.
    board.host.onTool(changed)
    // Only page records move the controls; strokes and the camera change on every frame and are left alone.
    const isPage = (record: { id: string }) => record.id.startsWith('page:')
    const stops = [board.core.history.on(changed), board.core.pages.onCurrent(changed), board.core.store.on((diff) => {
      if (diff.added.some(isPage) || diff.removed.some(isPage) || diff.updated.some((update) => isPage(update.after))) changed()
    })]
    changed()
    return () => { live = false; for (const stop of stops) stop() }
  }, [board])

  // A refusal note goes away on its own.
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const view = board?.view
  const core = board?.core
  const pageId = core?.pages.current ?? null
  const current = pageId ? core?.pages.get(pageId) : undefined
  const list = core ? core.pages.list().map((page) => ({ id: page.id, name: page.name })) : []
  const tool = board?.tool ?? 'pen'
  const split = splitToolbar(board ? board.host.tools.map((def) => ({ id: def.id, label: def.label })) : [], tool)

  /** Puts the keys back on the board after a mouse click on a control, so shortcuts keep working. */
  const focusBoard = useCallback(() => { board?.element?.querySelector<HTMLElement>('[role="application"]')?.focus({ preventScroll: true }) }, [board])
  const report = useCallback((result: { ok: boolean; message?: string }) => { setNotice(result.ok ? null : result.message ?? 'The board could not do that.') }, [])
  const frame = useCallback(() => view?.requestFrame(), [view])

  const setTool = useCallback((id: string, fromPointer = false) => {
    if (!board) return
    report(board.setTool(id))
    if (fromPointer) focusBoard()
  }, [board, focusBoard, report])

  const runAction = useCallback((id: BoardActionId, mode?: string) => {
    if (!view) return
    if (id === 'fix') {
      const fixed = view.fix()
      if (fixed.ok && fixed.value.length === 0) setNotice('Draw or select a stroke to fix first.')
      else report(fixed)
    } else if (id !== 'image') report(view.addFigure(mode))
  }, [view, report])

  const insertImage = useCallback((file: File) => {
    if (!view) return
    void file.arrayBuffer().then((buffer) => report(view.insertImage(new Uint8Array(buffer)))).catch(() => setNotice('The image could not be read.'))
  }, [view, report])

  const undo = useCallback((fromPointer = false) => { core?.history.undo(); frame(); if (fromPointer) focusBoard() }, [core, frame, focusBoard])
  const redo = useCallback((fromPointer = false) => { core?.history.redo(); frame(); if (fromPointer) focusBoard() }, [core, frame, focusBoard])

  // The zoom steps live behind the board's key map (`host.setAction`); a key press is their public route.
  const zoom = useCallback((action: ZoomAction) => {
    const key = board?.shell.keys.keysOf(action)[0]
    if (board && key) board.host.key(keyPressOf(key))
  }, [board])

  const setPaper = useCallback((paper: PaperId) => { if (view) report(view.setBackground(paper)) }, [view, report])
  const setPageSize = useCallback((size: PageSizeId) => { if (view) report(view.setLayout(size)) }, [view, report])
  const addPage = useCallback(() => { if (view) report(view.addPage()) }, [view, report])
  const addSheet = useCallback(() => { if (view) report(view.addSheet()) }, [view, report])
  const goToPage = useCallback((id: string) => { if (view) report(view.goToPage(id)) }, [view, report])
  const stepPage = useCallback((direction: 1 | -1) => { view?.stepPage(direction) }, [view])
  const renamePage = useCallback((name: string, id?: string) => {
    const next = name.trim()
    const target = id ?? pageId
    if (core && target && next) report(core.pages.renamePage(target, next))
  }, [core, pageId, report])
  const duplicatePage = useCallback((id?: string) => {
    const target = id ?? pageId
    if (!core || !target) return
    const made = core.pages.duplicatePage(target)
    report(made)
    if (made.ok && view) view.goToPage(made.value.id)
  }, [core, pageId, view, report])
  const deletePage = useCallback((id?: string) => { const target = id ?? pageId; if (core && target) report(core.pages.removePage(target)) }, [core, pageId, report])

  const download = useCallback((title: string) => {
    if (!board) return
    const file = board.save()
    if (!file.ok) { report(file); return }
    const url = URL.createObjectURL(new Blob([file.value], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = boardFileName(title)
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }, [board, report])

  const hint = useCallback((id: string, label: string) => withKey(label, board?.shell.keys.keysOf(id) ?? [], board?.shell.mac ?? false), [board])
  const keyOf = useCallback((id: string) => {
    const key = board?.shell.keys.keysOf(id)[0]
    return key ? describeKey(key, board.shell.mac) : undefined
  }, [board])

  return {
    ready: board !== null,
    tool,
    bar: split.bar,
    picked: split.picked,
    overflow: split.overflow,
    canUndo: core?.history.canUndo ?? false,
    canRedo: core?.history.canRedo ?? false,
    paper: (current?.background ?? 'none') as PaperId,
    pageSize: (current?.layout ?? 'infinite') as PageSizeId,
    pages: list,
    page: pageSwitch(list, pageId),
    hint,
    keyOf,
    notice,
    setTool,
    runAction,
    insertImage,
    undo,
    redo,
    zoom,
    setPaper,
    setPageSize,
    addPage,
    addSheet,
    goToPage,
    stepPage,
    renamePage,
    duplicatePage,
    deletePage,
    download,
  }
}
