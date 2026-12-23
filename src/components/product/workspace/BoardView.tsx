'use client'

import { useReducer, useState } from 'react'
import type { BoardControls } from '@/hooks/use-board-controls'
import { AppIcon } from '../AppIcon'
import { apiErrorMessage } from '../../../lib/api/errors'
import { useBoardControls } from '@/hooks/use-board-controls'
import { useBoardEditor } from '@/hooks/use-board-editor'
import { useBoardPagePictures } from '@/hooks/use-board-pages'
import { useBoardStyle } from '@/hooks/use-board-style'
import { useBoards } from '@/hooks/use-boards'
import { useNavigation } from '@/hooks/use-navigation'
import { useSpaces } from '@/hooks/use-spaces'
import { AssistantMascotButton } from './AssistantMascotButton'
import { BoardPageRail } from './BoardPageRail'
import { BoardSelectionBar } from './BoardSelectionBar'
import { BoardToolIcon } from './BoardToolIcon'
import { BoardToolbarDock } from './BoardToolbar'
import { BoardTutorMascotDock } from './BoardTutorMascot'
import { BoardViewportBar } from './BoardViewportBar'
import { PAGE_SIZES, PAPERS, ZOOM_ACTIONS } from './boardToolbarModel'
import { railTiles } from './boardPageRailModel'
import { boardBackTarget, boardLabel, boardSettings, KIND_NOUN, type BoardRecord } from './boardModel'
import { TitleInput } from './NoteView'
import { confirmTargetReducer } from './trashModel'
import { Select } from './Select'
import { SaveStatusIndicator, TopBarTrailing } from './WorkspaceChrome'
import { ActionMenu, ConfirmDialog, Dialog, EmptyState, ErrorState, PageFrame, SpaceGlyph, TopBar, buttonPrimary, buttonSecondary, inputClass, labelClass, type ActionMenuItem } from './ui'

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

/** A page a dialog acts on. */
type PageTarget = { id: string; name: string }

/** Renames a notebook page. */
function RenamePageDialog({ open, onClose, name, onRename }: { open: boolean; onClose: () => void; name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState(name)
  const submit = () => { if (draft.trim()) { onRename(draft); onClose() } }
  return <Dialog open={open} onClose={onClose} title="Rename page"
    footer={<><button type="button" onClick={onClose} className={buttonSecondary}>Cancel</button><button type="button" onClick={submit} disabled={!draft.trim()} className={buttonPrimary}>Rename</button></>}>
    <label className={labelClass} htmlFor="board-page-name">Page name</label>
    <input id="board-page-name" value={draft} maxLength={120} autoFocus onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') submit() }} className={inputClass} />
  </Dialog>
}

const glyph = (id: string) => <BoardToolIcon id={id} className="size-4 shrink-0" />

/** The board's settings in the top bar's ··· menu: the page (notebook), its paper and size, zoom, then the board itself. */
function settingsItems(controls: BoardControls, notebook: boolean, open: { rename: () => void; deletePage: () => void; move: () => void; trash: () => void; download: () => void }): ActionMenuItem[] {
  const sheets = controls.pageSize !== 'infinite'
  const items: ActionMenuItem[] = []
  if (notebook) items.push(
    { section: 'Page', label: 'Add page', icon: 'plus', onSelect: controls.addPage },
    ...(sheets ? [{ label: 'Add sheet', glyph: glyph('page'), onSelect: controls.addSheet }] : []),
    { label: 'Rename page…', icon: 'edit', onSelect: open.rename },
    { label: 'Duplicate page', icon: 'copy', onSelect: controls.duplicatePage },
    { label: 'Delete page…', icon: 'trash', destructive: true, disabled: controls.pages.length <= 1, onSelect: open.deletePage },
  )
  // A whiteboard is plain white: no paper or page-size choice. A notebook is always sheets: no endless size.
  if (notebook) items.push(...PAPERS.map((paper, at) => ({ section: at === 0 ? 'Paper' : undefined, label: paper.label, icon: 'paper' as const, checked: controls.paper === paper.id, onSelect: () => controls.setPaper(paper.id) })))
  if (notebook) items.push(...PAGE_SIZES.filter((size) => size.id !== 'infinite').map((size, at) => ({ section: at === 0 ? 'Page size' : undefined, label: size.label, glyph: glyph('page'), checked: controls.pageSize === size.id, onSelect: () => controls.setPageSize(size.id) })))
  // Sheets keep their own fit-to-width zoom, as on the SDK's own bar.
  items.push(...ZOOM_ACTIONS.map((zoom, at) => ({ section: at === 0 ? 'View' : undefined, label: zoom.label, glyph: glyph(zoom.id), hint: controls.keyOf(zoom.id), disabled: sheets, onSelect: () => controls.zoom(zoom.id) })))
  items.push(
    { section: notebook ? 'Notebook' : 'Whiteboard', label: 'Download board file', glyph: glyph('download'), onSelect: open.download },
    { label: 'Move to Space…', icon: 'space', onSelect: open.move },
    { label: 'Move to Trash', icon: 'trash', destructive: true, onSelect: open.trash },
  )
  return items
}

/** A notebook or whiteboard: its own top bar (title, Space, save state, actions) over the board. */
export function BoardRoute({ boardId }: { boardId: string }) {
  const { mountOn, ...editor } = useBoardEditor(boardId)
  const controls = useBoardControls(editor.instance)
  const style = useBoardStyle(editor.instance, controls.tool)
  const { boards, updateBoard, trashBoard } = useBoards()
  const { spaces } = useSpaces()
  const { navigate } = useNavigation()
  const [moveOpen, setMoveOpen] = useState(false)
  const [tutorOpen, setTutorOpen] = useState(false)
  const [trashState, dispatchTrash] = useReducer(confirmTargetReducer<string>, { phase: 'idle' })
  const [pageDelete, dispatchPageDelete] = useReducer(confirmTargetReducer<PageTarget>, { phase: 'idle' })
  const [renaming, setRenaming] = useState<PageTarget | null>(null)
  // The list copy follows renames and moves at once; the loaded copy covers a board not in the list yet.
  const board = boards.find((item) => item.id === boardId) ?? editor.board
  const space = board?.spaceId ? spaces.find((item) => item.id === board.spaceId) : undefined
  const title = board ? boardLabel(board.title, board.kind) : ''
  const conflict = editor.savePhase === 'conflict'
  const notebook = board ? boardSettings(board.kind).pages : false
  const pictures = useBoardPagePictures(editor.instance, notebook)
  const tiles = railTiles(controls.pages, controls.ready ? controls.pages[controls.page.index]?.id ?? null : null, pictures)
  const pageTarget = (id: string): PageTarget => ({ id, name: tiles.find((tile) => tile.id === id)?.label ?? controls.page.name })
  const currentTarget = (): PageTarget => pageTarget(controls.pages[controls.page.index]?.id ?? '')

  return <>
    <TopBar>
      {/* Focus mode hides the sidebar; this is the way out: the board's Space, else Home. */}
      <button type="button" onClick={() => navigate(boardBackTarget(board?.spaceId))} aria-label={space ? `Back to ${space.name}` : 'Back to Home'} title={space ? `Back to ${space.name}` : 'Back to Home'}
        className="flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm text-foreground hover:bg-surface">
        <AppIcon name="chevron" className="size-5 rotate-180" /><span className="hidden sm:inline">{space ? 'Back' : 'Home'}</span>
      </button>
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5">
        {space ? <><button type="button" onClick={() => navigate(`space:${space.id}`)} className="flex min-h-11 max-w-[40%] shrink items-center gap-1.5 rounded-lg px-1.5 text-sm text-muted hover:bg-surface hover:text-foreground"><SpaceGlyph icon={space.icon} size="sm" /><span className="truncate">{space.name}</span></button><span aria-hidden="true" className="text-subtle">/</span></> : null}
        {board ? <TitleInput key={boardId} title={title} disabled={false} label={`${board.kind === 'notebook' ? 'Notebook' : 'Whiteboard'} title`} onRename={(next) => void updateBoard(boardId, { title: next.trim() }).catch(() => {})} /> : null}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        {board && !editor.mountError ? conflict
          ? <button type="button" onClick={editor.reload} className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-danger hover:bg-surface"><AppIcon name="alert" className="size-4" /><span className="hidden sm:inline">{editor.saveLabel}.</span> Reload</button>
          : <SaveStatusIndicator label={editor.saveLabel} icon={editor.savePhase === 'offline' ? 'alert' : 'checkCircle'} />
          : null}
        {board ? <ActionMenu label={board.kind === 'notebook' ? 'Notebook actions' : 'Whiteboard actions'} items={controls.ready
          ? settingsItems(controls, notebook, {
            rename: () => setRenaming(currentTarget()),
            deletePage: () => dispatchPageDelete({ type: 'OPEN', target: currentTarget() }),
            move: () => setMoveOpen(true),
            trash: () => dispatchTrash({ type: 'OPEN', target: boardId }),
            download: () => controls.download(title),
          })
          : [
            { label: 'Move to Space…', icon: 'space', onSelect: () => setMoveOpen(true) },
            { label: 'Move to Trash', icon: 'trash', destructive: true, onSelect: () => dispatchTrash({ type: 'OPEN', target: boardId }) },
          ]} /> : null}
        {board ? <AssistantMascotButton open={tutorOpen} onClick={() => setTutorOpen((v) => !v)} /> : null}
        <TopBarTrailing />
      </div>
    </TopBar>

    {editor.saveError ? <p role="alert" className="mx-auto mt-2 w-fit max-w-full rounded-2xl bg-danger-surface px-3 py-1 text-xs text-danger">{editor.saveError}</p> : null}
    {editor.loading ? <div className="m-2 min-h-[60svh] flex-1 animate-pulse rounded-2xl bg-surface motion-reduce:animate-none" role="status" aria-label="Loading board" /> : null}
    {editor.notFound ? <PageFrame><EmptyState icon="board" title="Board not found" body="It may have been moved to Trash, or it belongs to another account." action={<button type="button" onClick={() => navigate('home')} className={buttonSecondary}>Home</button>} /></PageFrame>
      : editor.loadError ? <PageFrame><ErrorState message={apiErrorMessage(editor.loadError)} onRetry={editor.retryLoad} /></PageFrame> : null}
    {editor.mountError ? <PageFrame><ErrorState message={editor.mountError} onRetry={editor.reload} /></PageFrame> : null}
    {controls.notice ? <p role="status" className="mx-auto mt-2 w-fit max-w-full rounded-2xl bg-surface px-3 py-1 text-xs text-muted">{controls.notice}</p> : null}
    {/* The board fills what is left of the content box; its toolbar floats over the top of it. The board sizes itself to the mount element. */}
    {board && !editor.loadError && !editor.mountError ? <div className="relative flex min-h-0 w-full flex-1 flex-col">
      <div ref={mountOn} aria-label={title} className="relative h-[calc(100svh-4.5rem)] min-h-0 w-full overflow-hidden lg:h-auto lg:flex-1" />
      {controls.ready ? <BoardToolbarDock key={board.kind} kind={board.kind} board={editor.instance} controls={controls} style={style} /> : null}
      {controls.ready ? <BoardSelectionBar board={editor.instance} /> : null}
      {controls.ready ? <BoardViewportBar board={editor.instance} controls={controls} notebook={notebook} /> : null}
      {/* Bottom left: a notebook's pages, kept small and out of the way of the drawing. */}
      {controls.ready && notebook ? <div className="pointer-events-none absolute bottom-2 left-2 top-[4.25rem] z-10 flex items-end sm:bottom-3 sm:left-3">
        <BoardPageRail tiles={tiles} actions={{
          goTo: controls.goToPage,
          add: controls.addPage,
          rename: (id) => setRenaming(pageTarget(id)),
          duplicate: controls.duplicatePage,
          remove: (id) => dispatchPageDelete({ type: 'OPEN', target: pageTarget(id) }),
          canRemove: controls.pages.length > 1,
        }} />
      </div> : null}
      <BoardTutorMascotDock
        open={tutorOpen}
        onClose={() => setTutorOpen(false)}
        surface={board.kind === 'notebook' ? 'notebook' : 'whiteboard'}
        board={editor.instance}
        boardId={board.id}
        spaceId={board.spaceId}
      />
    </div> : null}

    {board ? <MoveDialog key={`${moveOpen}-${board.spaceId}`} open={moveOpen} onClose={() => setMoveOpen(false)} board={board} /> : null}
    <RenamePageDialog key={renaming ? `${renaming.id}-${renaming.name}` : 'closed'} open={renaming !== null} onClose={() => setRenaming(null)} name={renaming?.name ?? ''} onRename={(name) => { if (renaming) controls.renamePage(name, renaming.id) }} />
    <ConfirmDialog open={pageDelete.phase !== 'idle'} onClose={() => dispatchPageDelete({ type: 'CANCEL' })} destructive confirmLabel="Delete page"
      title={`Delete “${pageDelete.phase === 'idle' ? '' : pageDelete.target.name}”?`} body="Everything on this page is removed with it."
      onConfirm={() => { if (pageDelete.phase === 'idle') return; const target = pageDelete.target; dispatchPageDelete({ type: 'SUBMIT' }); controls.deletePage(target.id); dispatchPageDelete({ type: 'DONE' }) }} />
    <ConfirmDialog open={trashState.phase !== 'idle'} onClose={() => dispatchTrash({ type: 'CANCEL' })} destructive confirmLabel="Move to Trash"
      title={`Move “${title}” to Trash?`} body="You can restore it from Trash in Settings."
      onConfirm={() => { dispatchTrash({ type: 'SUBMIT' }); void trashBoard(boardId).catch(() => {}).finally(() => dispatchTrash({ type: 'DONE' })) }} />
  </>
}
