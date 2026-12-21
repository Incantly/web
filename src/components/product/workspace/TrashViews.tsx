'use client'

import { useEffect, useReducer } from 'react'
import { AppIcon } from '../AppIcon'
import { apiErrorMessage } from '../../../lib/api/errors'
import type { SharedWithMeItemDto } from '@/lib/api/notes'
import { useNavigation } from '@/hooks/use-navigation'
import { useNoteIntent } from '@/hooks/use-note-prefetch'
import { useSharedNotes } from '@/hooks/use-shared-notes'
import { useSharing } from '@/hooks/use-sharing'
import { useTrash } from '@/hooks/use-trash'
import { useBoards } from '@/hooks/use-boards'
import { boardLabel } from './boardModel'
import { KIND_ICON, KIND_LABEL } from './homeModel'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'
import { updatedLabel } from './SpaceViews'
import { confirmTargetReducer, LEAVE_SHARED_NOTE_COPY, leaveSharedNoteTitle, trashDeletedCopy, trashPurgeCopy } from './trashModel'
import { ActionMenu, ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageFrame, PageHeading, buttonPrimary, buttonSecondary } from './ui'

const trashRestoreBtn =
  'gloss-btn gloss-btn--light inline-flex h-7 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-foreground disabled:cursor-not-allowed disabled:opacity-60'
const trashDeleteBtn =
  'gloss-btn gloss-btn--fill inline-flex h-7 items-center justify-center gap-1.5 rounded-lg bg-danger px-2.5 text-xs font-semibold text-inverse disabled:cursor-not-allowed disabled:opacity-60'

/** The Trash list, shown inside Settings: deleted notes with Restore, Delete forever, and Empty trash; then trashed boards. */
export function TrashList() {
  const {
    trashed,
    status: trashStatus,
    restoringId,
    restoreNote,
    restoreError,
    clearRestoreError,
    restored,
    clearRestored,
    purgingId,
    emptyingTrash,
    purgeNote,
    emptyTrash,
    purgeError,
    clearPurgeError,
  } = useTrash()
  const { openNote } = useNavigation()
  const { closeSettings } = useWorkspaceUI()
  const { trashed: trashedBoards, emptyTrashedBoards, busyId: boardBusyId } = useBoards()
  const [purgeTarget, dispatchPurge] = useReducer(
    confirmTargetReducer<{ id: string; title: string } | { all: true }>,
    { phase: 'idle' },
  )
  const hasTrash = trashed.length > 0 || trashedBoards.length > 0
  const busy = restoringId !== null || purgingId !== null || emptyingTrash || boardBusyId !== null
  const emptyingAll = emptyingTrash || boardBusyId === '__all__'
  return <div className="mt-1">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="min-w-0 flex-1 basis-56 text-sm leading-6 text-muted">Deleted notes and boards stay here for 30 days, then they’re removed for good. Restoring brings them back.</p>
      {hasTrash ? (
        <button
          type="button"
          onClick={() => dispatchPurge({ type: 'OPEN', target: { all: true } })}
          disabled={busy}
          className={trashDeleteBtn}
          aria-label="Empty trash"
        >
          <AppIcon name="trash" className="size-3.5" />{emptyingAll ? 'Emptying…' : 'Empty trash'}
        </button>
      ) : null}
    </div>
    {restored ? <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-foreground/[0.04] px-4 py-3 text-sm text-foreground">
      <span className="flex min-w-0 items-center gap-2"><AppIcon name="checkCircle" className="size-4 shrink-0 text-muted" /><span className="truncate">“{restored.title || 'Untitled note'}” is back in your notes.</span></span>
      <span className="flex gap-2">
        <button type="button" onClick={() => { closeSettings(); openNote(restored.id) }} className={buttonPrimary}>Open note</button>
        <button type="button" onClick={clearRestored} className={buttonSecondary}>Dismiss</button>
      </span>
    </div> : null}
    {restoreError ? <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(restoreError)}</span>
      <button type="button" onClick={clearRestoreError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    {purgeError ? <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(purgeError)}</span>
      <button type="button" onClick={clearPurgeError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    <div className="mt-4">
      {trashStatus.loading ? <ListSkeleton rows={4} label="Loading trash" />
        : trashStatus.error ? <ErrorState message={apiErrorMessage(trashStatus.error)} onRetry={trashStatus.retry} />
        : trashed.length ? <><ul className="divide-y divide-default">
        {trashed.map((note) => {
          const restoring = restoringId === note.id
          const purging = purgingId === note.id
          const label = note.title || 'Untitled note'
          return <li key={note.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-foreground/[0.05] text-muted"><AppIcon name="document" className="size-4" /></span>
            <span className="min-w-0 flex-1 basis-48"><span className="block truncate text-sm font-medium text-foreground">{label}</span>
              <span className="mt-0.5 block truncate text-xs text-muted">{trashDeletedCopy(note.deletedAt)} · {trashPurgeCopy(note.purgeAt)}</span></span>
            <span className="flex gap-1.5">
              <button type="button" onClick={() => void restoreNote(note.id)} disabled={busy} className={trashRestoreBtn} aria-label={restoring ? `Restoring ${label}` : `Restore ${label}`}>
                <AppIcon name="restore" className="size-3.5" />{restoring ? 'Restoring…' : 'Restore'}
              </button>
              <button type="button" onClick={() => dispatchPurge({ type: 'OPEN', target: { id: note.id, title: label } })} disabled={busy} className={trashDeleteBtn} aria-label={purging ? `Deleting ${label}` : `Delete ${label} forever`}>
                <AppIcon name="trash" className="size-3.5" />{purging ? 'Deleting…' : 'Delete forever'}
              </button>
            </span>
          </li>
        })}
      </ul>
        {trashStatus.hasMore ? <div className="mt-4 flex justify-center"><button type="button" onClick={trashStatus.loadMore} disabled={trashStatus.loadingMore} className={buttonSecondary}>{trashStatus.loadingMore ? 'Loading…' : 'Load more'}</button></div> : null}
      </> : trashedBoards.length ? null : <EmptyState icon="trash" title="Trash is empty" body="Notes you delete stay here for 30 days, in case you change your mind." />}
    </div>
    <ConfirmDialog
      open={purgeTarget.phase !== 'idle'}
      onClose={() => dispatchPurge({ type: 'CANCEL' })}
      destructive
      confirmLabel={purgeTarget.phase !== 'idle' && 'all' in purgeTarget.target ? 'Empty trash' : 'Delete forever'}
      title={purgeTarget.phase === 'idle' ? '' : 'all' in purgeTarget.target ? 'Empty Trash?' : `Delete “${purgeTarget.target.title}” forever?`}
      body={purgeTarget.phase !== 'idle' && 'all' in purgeTarget.target
        ? 'This can’t be undone. Every note and board in your Trash will be permanently deleted.'
        : 'This can’t be undone. The note and its history will be permanently deleted.'}
      onConfirm={() => {
        if (purgeTarget.phase !== 'confirming') return
        const target = purgeTarget.target
        dispatchPurge({ type: 'SUBMIT' })
        const run = 'all' in target
          ? (async () => {
              if (trashed.length) await emptyTrash()
              if (trashedBoards.length) await emptyTrashedBoards()
            })()
          : purgeNote(target.id)
        void run.finally(() => dispatchPurge({ type: 'DONE' }))
      }}
    />
    <TrashedBoards />
  </div>
}

/** Trashed notebooks and whiteboards, under the notes: restore, or delete for good after a confirm. */
function TrashedBoards() {
  const { trashed, trashStatus, busyId, restoreBoard, deleteBoardForever, actionError, clearActionError } = useBoards()
  const [purge, dispatchPurge] = useReducer(confirmTargetReducer<{ id: string; title: string }>, { phase: 'idle' })
  if (trashStatus.loading || (!trashStatus.error && !trashed.length)) return null
  return <section aria-labelledby="trash-boards-heading" className="mt-8">
    <h3 id="trash-boards-heading" className="text-sm font-semibold text-foreground">Boards</h3>
    {actionError ? <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(actionError)}</span>
      <button type="button" onClick={clearActionError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    {trashStatus.error ? <div className="mt-3"><ErrorState message={apiErrorMessage(trashStatus.error)} onRetry={trashStatus.retry} /></div>
      : <ul className="mt-2 divide-y divide-default">
      {trashed.map((board) => {
        const title = boardLabel(board.title, board.kind)
        const busy = busyId === board.id
        return <li key={board.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-foreground/[0.05] text-muted"><AppIcon name={KIND_ICON[board.kind]} className="size-4" /></span>
          <span className="min-w-0 flex-1 basis-48"><span className="block truncate text-sm font-medium text-foreground">{title}</span>
            <span className="mt-0.5 block truncate text-xs text-muted">{KIND_LABEL[board.kind]} · {trashDeletedCopy(board.trashedAt ? new Date(board.trashedAt).toISOString() : null)}</span></span>
          <span className="flex gap-1.5">
            <button type="button" onClick={() => void restoreBoard(board.id)} disabled={busyId !== null} className={trashRestoreBtn} aria-label={`Restore ${title}`}><AppIcon name="restore" className="size-3.5" />{busy ? 'Working…' : 'Restore'}</button>
            <button type="button" onClick={() => dispatchPurge({ type: 'OPEN', target: { id: board.id, title } })} disabled={busyId !== null} className={trashDeleteBtn} aria-label={`Delete ${title} forever`}><AppIcon name="trash" className="size-3.5" />Delete forever</button>
          </span>
        </li>
      })}
    </ul>}
    <ConfirmDialog open={purge.phase !== 'idle'} onClose={() => dispatchPurge({ type: 'CANCEL' })} destructive confirmLabel="Delete forever"
      title={`Delete “${purge.phase === 'idle' ? '' : purge.target.title}” forever?`} body="This can’t be undone. The board and every page on it are removed for good."
      onConfirm={() => { if (purge.phase !== 'confirming') return; const { id } = purge.target; dispatchPurge({ type: 'SUBMIT' }); void deleteBoardForever(id).finally(() => dispatchPurge({ type: 'DONE' })) }} />
  </section>
}

/** Old Trash links: Trash lives in Settings now, so go home and open it there. */
export function TrashRedirect() {
  const { navigate } = useNavigation()
  const { openSettings } = useWorkspaceUI()
  useEffect(() => {
    navigate('home')
    openSettings('trash')
  }, [navigate, openSettings])
  return null
}

export function SharedWithMeView() {
  const { shared, status: sharedStatus, leaveSharedNote } = useSharedNotes()
  const { openNote } = useNavigation()
  const { openShareDialog } = useSharing()
  const noteIntent = useNoteIntent()
  const [removeState, dispatchRemove] = useReducer(confirmTargetReducer<SharedWithMeItemDto>, { phase: 'idle' })
  const onConfirmRemove = async () => {
    if (removeState.phase !== 'confirming') return
    const target = removeState.target
    dispatchRemove({ type: 'SUBMIT' })
    try {
      await leaveSharedNote(target.note.id, target.id)
    } finally {
      dispatchRemove({ type: 'DONE' })
    }
  }
  return <PageFrame>
    <PageHeading title="Shared with me" subtitle="Notes other people shared with you. Open one to read it; what you can change depends on your role." />
    <div className="mt-8">
      {sharedStatus.loading ? <ListSkeleton rows={6} label="Loading shared notes" />
        : sharedStatus.error ? <ErrorState message={apiErrorMessage(sharedStatus.error)} onRetry={sharedStatus.retry} />
        : shared.length ? <><ul className="divide-y divide-default border-y border-default">
        {shared.map((item) => <li key={item.id} className="flex items-center gap-2">
          <button type="button" onClick={() => openNote(item.note.id)} {...noteIntent(item.note.id)} className="flex min-h-[4.25rem] min-w-0 flex-1 items-center gap-3 py-3 text-left">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-muted"><AppIcon name="share" className="size-4" /></span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-foreground">{item.note.title || 'Untitled note'}</span>
              <span className="mt-0.5 block truncate text-xs text-muted">Shared by {item.note.owner.name} · Updated {updatedLabel(Date.parse(item.note.updatedAt) || 0)}</span></span>
          </button>
          <ActionMenu label={`Actions for ${item.note.title || 'note'}`} items={[
            { label: 'Share', icon: 'share', onSelect: () => openShareDialog(item.note.id) },
            { label: 'Delete', icon: 'trash', destructive: true, onSelect: () => dispatchRemove({ type: 'OPEN', target: item }) },
          ]} />
        </li>)}
      </ul>
        {sharedStatus.hasMore ? <div className="mt-4 flex justify-center"><button type="button" onClick={sharedStatus.loadMore} disabled={sharedStatus.loadingMore} className={buttonSecondary}>{sharedStatus.loadingMore ? 'Loading…' : 'Load more notes'}</button></div> : null}
      </> : <EmptyState icon="share" title="No shared notes" body="When someone shares a note with you, it shows up here." />}
    </div>
    <ConfirmDialog
      open={removeState.phase !== 'idle'}
      onClose={() => dispatchRemove({ type: 'CANCEL' })}
      destructive
      confirmLabel={LEAVE_SHARED_NOTE_COPY.confirmLabel}
      title={leaveSharedNoteTitle(removeState.phase === 'idle' ? '' : removeState.target.note.title)}
      body={LEAVE_SHARED_NOTE_COPY.body}
      onConfirm={() => { void onConfirmRemove() }}
    />
  </PageFrame>
}
