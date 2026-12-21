'use client'

import { useReducer, useState } from 'react'
import { AppIcon } from '../AppIcon'
import { apiErrorMessage } from '../../../lib/api/errors'
import { useBoardControls } from '@/hooks/use-board-controls'
import { useBoardEditor } from '@/hooks/use-board-editor'
import { useBoards } from '@/hooks/use-boards'
import { useNavigation } from '@/hooks/use-navigation'
import { useSpaces } from '@/hooks/use-spaces'
import { BoardToolbar } from './BoardToolbar'
import { boardLabel, KIND_NOUN, type BoardRecord } from './boardModel'
import { TitleInput } from './NoteView'
import { confirmTargetReducer } from './trashModel'
import { Select } from './Select'
import { ConnectionBanner, TopBarLeading, TopBarTrailing } from './WorkspaceChrome'
import { ActionMenu, ConfirmDialog, Dialog, EmptyState, ErrorState, PageFrame, SpaceGlyph, TopBar, buttonPrimary, buttonSecondary, labelClass } from './ui'

/** Moves a board into a Space, or out of every Space. */
function MoveDialog({ open, onClose, board }: { open: boolean; onClose: () => void; board: BoardRecord }) {
  const { spaces } = useSpaces()
  const { updateBoard } = useBoards()
  const [target, setTarget] = useState(board.spaceId ?? '')
  const [error, setError] = useState<unknown>(null)
  const [moving, setMoving] = useState(false)
  const move = async () => {
    setMoving(true)
    setError(null)
    try { await updateBoard(board.id, { spaceId: target || null }); onClose() } catch (failure) { setError(failure) } finally { setMoving(false) }
  }
  return <Dialog open={open} onClose={onClose} title="Move to Space" description={`Pick where this ${KIND_NOUN[board.kind]} lives. It can also stand on its own.`}
    footer={<><button type="button" onClick={onClose} className={buttonSecondary}>Cancel</button><button type="button" onClick={() => void move()} disabled={moving || target === (board.spaceId ?? '')} className={buttonPrimary}>{moving ? 'Moving…' : 'Move'}</button></>}>
    <label className={labelClass} htmlFor="board-move-space">Space</label>
    <Select id="board-move-space" value={target} onChange={(event) => setTarget(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-default bg-surface px-3.5 text-base text-foreground">
      <option value="">No Space</option>
      {spaces.filter((space) => space.status === 'ACTIVE').map((space) => <option key={space.id} value={space.id}>{space.name}</option>)}
    </Select>
    {error ? <p role="alert" className="mt-3 text-sm text-danger">{apiErrorMessage(error)}</p> : null}
  </Dialog>
}

/** A notebook or whiteboard: its own top bar (title, Space, save state, actions) over the board. */
export function BoardRoute({ boardId }: { boardId: string }) {
  const { mountOn, ...editor } = useBoardEditor(boardId)
  const controls = useBoardControls(editor.instance)
  const { boards, updateBoard, trashBoard } = useBoards()
  const { spaces } = useSpaces()
  const { navigate } = useNavigation()
  const [moveOpen, setMoveOpen] = useState(false)
  const [trashState, dispatchTrash] = useReducer(confirmTargetReducer<string>, { phase: 'idle' })
  // The list copy follows renames and moves at once; the loaded copy covers a board not in the list yet.
  const board = boards.find((item) => item.id === boardId) ?? editor.board
  const space = board?.spaceId ? spaces.find((item) => item.id === board.spaceId) : undefined
  const title = board ? boardLabel(board.title, board.kind) : ''
  const conflict = editor.savePhase === 'conflict'

  return <>
    <TopBar banner={<ConnectionBanner />}>
      <TopBarLeading />
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5">
        {space ? <><button type="button" onClick={() => navigate(`space:${space.id}`)} className="flex min-h-11 max-w-[40%] shrink items-center gap-1.5 rounded-lg px-1.5 text-sm text-muted hover:bg-surface hover:text-foreground"><SpaceGlyph icon={space.icon} size="sm" /><span className="truncate">{space.name}</span></button><span aria-hidden="true" className="text-subtle">/</span></> : null}
        {board ? <TitleInput key={boardId} title={title} disabled={false} label={`${board.kind === 'notebook' ? 'Notebook' : 'Whiteboard'} title`} onRename={(next) => void updateBoard(boardId, { title: next.trim() }).catch(() => {})} /> : null}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        {board && !editor.mountError ? conflict
          ? <button type="button" onClick={editor.reload} className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-danger hover:bg-surface"><AppIcon name="alert" className="size-4" /><span className="hidden sm:inline">{editor.saveLabel}.</span> Reload</button>
          : <span role="status" className="flex min-h-11 items-center gap-1.5 px-2 text-xs text-muted"><AppIcon name={editor.savePhase === 'offline' ? 'alert' : 'checkCircle'} className="size-4" /><span className="hidden sm:inline">{editor.saveLabel}</span></span>
          : null}
        {board ? <ActionMenu label={board.kind === 'notebook' ? 'Notebook actions' : 'Whiteboard actions'} items={[
          { label: 'Move to Space…', icon: 'space', onSelect: () => setMoveOpen(true) },
          { label: 'Move to Trash', icon: 'trash', destructive: true, onSelect: () => dispatchTrash({ type: 'OPEN', target: boardId }) },
        ]} /> : null}
        <TopBarTrailing />
      </div>
    </TopBar>

    {editor.saveError ? <p role="alert" className="mx-auto mt-2 w-fit max-w-full rounded-2xl bg-danger-surface px-3 py-1 text-xs text-danger">{editor.saveError}</p> : null}
    {editor.loading ? <div className="m-2 min-h-[60svh] flex-1 animate-pulse rounded-2xl bg-surface motion-reduce:animate-none" role="status" aria-label="Loading board" /> : null}
    {editor.notFound ? <PageFrame><EmptyState icon="board" title="Board not found" body="It may have been moved to Trash, or it belongs to another account." action={<button type="button" onClick={() => navigate('home')} className={buttonSecondary}>Home</button>} /></PageFrame>
      : editor.loadError ? <PageFrame><ErrorState message={apiErrorMessage(editor.loadError)} onRetry={editor.retryLoad} /></PageFrame> : null}
    {editor.mountError ? <PageFrame><ErrorState message={editor.mountError} onRetry={editor.reload} /></PageFrame> : null}
    {controls.notice ? <p role="status" className="mx-auto mt-2 w-fit max-w-full rounded-2xl bg-surface px-3 py-1 text-xs text-muted">{controls.notice}</p> : null}
    {/* The board fills what is left of the content box, under its toolbar; it sizes itself to this element. */}
    {board && !editor.loadError && !editor.mountError ? <>
      <BoardToolbar controls={controls} />
      <div ref={mountOn} aria-label={title} className="relative h-[calc(100svh-8.25rem)] min-h-0 w-full overflow-hidden lg:h-auto lg:flex-1" />
    </> : null}

    {board ? <MoveDialog key={`${moveOpen}-${board.spaceId}`} open={moveOpen} onClose={() => setMoveOpen(false)} board={board} /> : null}
    <ConfirmDialog open={trashState.phase !== 'idle'} onClose={() => dispatchTrash({ type: 'CANCEL' })} destructive confirmLabel="Move to Trash"
      title={`Move “${title}” to Trash?`} body="You can restore it from Trash in Settings."
      onConfirm={() => { dispatchTrash({ type: 'SUBMIT' }); void trashBoard(boardId).catch(() => {}).finally(() => dispatchTrash({ type: 'DONE' })) }} />
  </>
}
