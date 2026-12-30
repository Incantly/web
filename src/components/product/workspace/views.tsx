'use client'

import { useMemo, useReducer, useState } from 'react'
import { AppIcon } from '../AppIcon'
import { useCurrentUser } from '../SessionGate'
import { displayName, firstName, greeting } from '../../../lib/identity'
import type { NoteRecord, SpaceRecord } from './model'
import { updatedLabel } from './SpaceViews'
import { useSpaceActions } from './useSpaces'
import { BulkActionBar, SelectToggleButton, SelectionCheckbox, runBatched, useBulkSelection } from './bulkSelection'
import { confirmTargetReducer, DELETE_NOTE_COPY, deleteNoteTitle, LEAVE_SHARED_NOTE_COPY, leaveSharedNoteTitle } from './trashModel'
import { apiErrorMessage } from '../../../lib/api/errors'
import type { SharedWithMeItemDto } from '../../../lib/api/notes'
import { useNavigation } from '@/hooks/use-navigation'
import { useBoards } from '@/hooks/use-boards'
import { useNotes } from '@/hooks/use-notes'
import { useNoteIntent } from '@/hooks/use-note-prefetch'
import { useSharedNotes } from '@/hooks/use-shared-notes'
import { useSharing } from '@/hooks/use-sharing'
import { useSpaces } from '@/hooks/use-spaces'
import { useViewMode } from '@/hooks/use-view-mode'
import { useHome } from '@/hooks/use-home'
import { CONTINUE_LIMIT, KIND_ICON, KIND_LABEL, showSeeAll } from './homeModel'
import { GlassFile } from './GlassFile'
import { boardThumbnailUrl } from '../../../lib/api/boards'
import { NewSpaceKey, SpaceFolder } from './SpaceFolder'
import { PickerDialog } from './dialogs'
import { ActionMenu, ConfirmDialog, EmptyState, ErrorState, ListSkeleton, NotesGridSkeleton, PageFrame, PageHeading, SharedBadge, SpaceGlyph, SplitButton, Tabs, buttonPrimary, buttonSecondary } from './ui'

/** Loading state of the server notes list. */
export type ListStatus = { loading: boolean; error: unknown; retry: () => void; hasMore?: boolean; loadMore?: () => void; loadingMore?: boolean }

function spaceName(spaces: SpaceRecord[], id: string | null) {
  return id ? spaces.find((space) => space.id === id)?.name : undefined
}

type NoteOwnerInfo = { label: string; initial?: string; avatarUrl: string | null }

function OwnerCell({ owner }: { owner: NoteOwnerInfo }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2 text-sm text-muted" title={owner.label}>
      {owner.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={owner.avatarUrl} alt="" className="size-7 shrink-0 rounded-full object-cover" />
      ) : owner.initial ? (
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-inverse">
          {owner.initial}
        </span>
      ) : (
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-surface text-muted">
          <AppIcon name="user" className="size-3.5" />
        </span>
      )}
      <span className="truncate">{owner.label}</span>
    </span>
  )
}

function NoteRowMenu({
  note,
  onMoveToSpace,
  moveDisabled,
  moveHint,
  onShare,
  onRequestDelete,
}: {
  note: NoteRecord
  onMoveToSpace?: () => void
  moveDisabled?: boolean
  moveHint?: string
  onShare: () => void
  onRequestDelete: () => void
}) {
  return <ActionMenu label={`Actions for ${note.title || 'note'}`} items={[
    ...(onMoveToSpace ? [{ label: 'Move to Space', icon: 'space' as const, onSelect: onMoveToSpace, disabled: moveDisabled, hint: moveHint }] : []),
    { label: 'Share', icon: 'share', onSelect: onShare },
    { label: 'Delete', icon: 'trash', destructive: true, onSelect: onRequestDelete },
  ]} />
}

export function HomeView() {
  const { notes, status: notesStatus, createNote, deleteNote } = useNotes()
  const { spaces } = useSpaces()
  const { navigate, openBoard } = useNavigation()
  const { trashBoard } = useBoards()
  const { openShareDialog } = useSharing()
  const noteIntent = useNoteIntent()
  const home = useHome()
  const [deleteState, dispatchDelete] = useReducer(confirmTargetReducer<NoteRecord>, { phase: 'idle' })
  const onConfirmDelete = async () => {
    if (deleteState.phase !== 'confirming') return
    const target = deleteState.target
    dispatchDelete({ type: 'SUBMIT' })
    try {
      await deleteNote(target.id)
    } finally {
      dispatchDelete({ type: 'DONE' })
    }
  }
  const user = useCurrentUser()
  const spaceActions = useSpaceActions(user.id)
  const noteById = (id: string) => notes.find((note) => note.id === id)

  const recentIds = useMemo(() => home.items.map((item) => item.id), [home.items])
  const recentSelection = useBulkSelection(recentIds)
  const [confirmRecentBulk, setConfirmRecentBulk] = useState(false)
  const [recentBulkBusy, setRecentBulkBusy] = useState(false)
  const [recentBulkError, setRecentBulkError] = useState<string | null>(null)

  const topSpaceIds = useMemo(() => home.topSpaces.map((space) => space.id), [home.topSpaces])
  const spaceSelection = useBulkSelection(topSpaceIds)
  const [confirmSpaceBulk, setConfirmSpaceBulk] = useState(false)
  const [spaceBulkBusy, setSpaceBulkBusy] = useState(false)
  const [spaceBulkError, setSpaceBulkError] = useState<string | null>(null)

  const selectedRecentItems = useMemo(() => {
    const picked = new Set(recentSelection.selectedVisibleIds)
    return home.items.filter((item) => picked.has(item.id))
  }, [home.items, recentSelection.selectedVisibleIds])

  const selectedTopSpaces = useMemo(() => {
    const picked = new Set(spaceSelection.selectedVisibleIds)
    return home.topSpaces.filter((space) => picked.has(space.id))
  }, [home.topSpaces, spaceSelection.selectedVisibleIds])

  const onConfirmRecentBulk = async () => {
    if (!selectedRecentItems.length || recentBulkBusy) return
    setRecentBulkBusy(true)
    setRecentBulkError(null)
    try {
      const { failed } = await runBatched(selectedRecentItems, (item) =>
        item.kind === 'note' ? deleteNote(item.id) : trashBoard(item.id),
      )
      recentSelection.clear()
      if (failed.length) {
        setRecentBulkError(
          `Could not move ${failed.length} ${failed.length === 1 ? 'item' : 'items'} to Trash: ${apiErrorMessage(failed[0]!.error)}`,
        )
      }
    } finally {
      setRecentBulkBusy(false)
      setConfirmRecentBulk(false)
    }
  }

  const onConfirmSpaceBulk = async () => {
    if (!selectedTopSpaces.length || spaceBulkBusy) return
    setSpaceBulkBusy(true)
    setSpaceBulkError(null)
    try {
      const { failed } = await runBatched(selectedTopSpaces, (space) =>
        spaceActions.remove.mutateAsync(space.id),
      )
      spaceSelection.clear()
      if (failed.length) {
        setSpaceBulkError(
          `Could not delete ${failed.length} ${failed.length === 1 ? 'Space' : 'Spaces'}: ${apiErrorMessage(failed[0]!.error)}`,
        )
      }
    } finally {
      setSpaceBulkBusy(false)
      setConfirmSpaceBulk(false)
    }
  }

  return <PageFrame wide>
    <PageHeading title={`${greeting()}, ${firstName(user)}.`} subtitle="Write a note, draw on a board, or pick up where you left off." />
    <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Start something new">
      {home.startItems.map((item) => <button type="button" key={item.action} onClick={() => home.start(item.action)} disabled={!item.available}
        className="gf-start group flex min-h-[10rem] flex-col justify-between gap-4 rounded-[1.25rem] p-4 text-left disabled:cursor-not-allowed sm:min-h-[11rem] sm:p-5">
        <span className="flex items-start justify-between gap-2">
          <span className="gf-start-icon"><AppIcon name={item.icon} className="size-6" /></span>
          {item.available ? <span className="gf-start-plus" aria-hidden="true"><AppIcon name="plus" className="size-4" /></span> : <span className="rounded-full bg-foreground/[0.06] px-2.5 py-1 text-[0.7rem] font-medium text-muted">Soon</span>}
        </span>
        <span className="min-w-0"><span className="block text-[0.95rem] font-semibold text-foreground">{item.label}</span><span className="mt-1 block text-xs leading-5 text-muted">{item.hint}</span></span>
      </button>)}
    </section>
    {notesStatus.loading || notesStatus.error || home.workTotal ? <section aria-labelledby="continue-heading" className="mt-10 min-w-0">
      <div className="flex items-center justify-between gap-4">
        <h2 id="continue-heading" className="font-display text-[1.6rem] font-normal tracking-[-0.03em] text-foreground">Recent</h2>
        <div className="flex items-center gap-2">
          {home.items.length ? (
            <SelectToggleButton
              active={recentSelection.active}
              onToggle={() => (recentSelection.active ? recentSelection.clear() : recentSelection.enter())}
            />
          ) : null}
          {showSeeAll(home.notesTotal, CONTINUE_LIMIT) ? <button type="button" onClick={() => navigate('notes')} className="min-h-11 rounded-lg px-3 text-sm font-medium text-button hover:bg-surface">See all</button> : null}
        </div>
      </div>
      <div className="mt-2"><Tabs tabs={home.tabs} value={home.filter} onChange={home.setFilter} label="Filter recent work" /></div>
      <div className="mt-4">
        <BulkActionBar
          selection={recentSelection}
          totalCount={home.items.length}
          deleteLabel="Move to Trash"
          busy={recentBulkBusy}
          error={recentBulkError}
          onClearError={() => setRecentBulkError(null)}
          onRequestDelete={() => setConfirmRecentBulk(true)}
        />
      </div>
      {notesStatus.loading ? <div className="mt-5"><NotesGridSkeleton count={4} label="Loading recent work" /></div>
        : notesStatus.error ? <div className="mt-4"><ErrorState message={apiErrorMessage(notesStatus.error)} onRetry={notesStatus.retry} /></div>
        : home.items.length ? <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {home.items.map((item) => {
            if (item.kind !== 'note') return <li key={item.id} className="min-w-0">
              <GlassFile id={item.id} name={item.title} meta={[KIND_LABEL[item.kind], spaceName(spaces, item.spaceId), `Edited ${updatedLabel(item.updatedAt)}`].filter(Boolean).join(' · ')} icon={KIND_ICON[item.kind]}
                art={item.kind === 'notebook' ? 'lines' : 'dots'} picture={item.thumbnailRevision != null ? boardThumbnailUrl(item.id, item.thumbnailRevision) : null} onOpen={() => openBoard(item.id)}
                selected={recentSelection.isSelected(item.id)}
                selectionActive={recentSelection.active}
                onToggleSelect={(shiftKey) => recentSelection.toggle(item.id, shiftKey)}
                actions={<ActionMenu label={`Actions for ${item.title}`} items={[{ label: 'Move to Trash', icon: 'trash', destructive: true, onSelect: () => void trashBoard(item.id).catch(() => {}) }]} />} />
            </li>
            const note = noteById(item.id)
            return <li key={item.id} className="min-w-0">
              <GlassFile id={item.id} name={item.title} meta={[KIND_LABEL[item.kind], spaceName(spaces, item.spaceId), `Edited ${updatedLabel(item.updatedAt)}`].filter(Boolean).join(' · ')} icon={KIND_ICON[item.kind]}
                onOpen={() => navigate(`note:${item.id}`)} intent={noteIntent(item.id)} badge={item.shared ? <SharedBadge /> : null}
                selected={recentSelection.isSelected(item.id)}
                selectionActive={recentSelection.active}
                onToggleSelect={(shiftKey) => recentSelection.toggle(item.id, shiftKey)}
                actions={note ? <NoteRowMenu note={note} onShare={() => openShareDialog(note.id)} onRequestDelete={() => dispatchDelete({ type: 'OPEN', target: note })} /> : null} />
            </li>
          })}
        </ul>
        : home.filter === 'boards' ? <div className="mt-4"><EmptyState icon="board" title="No boards yet" body="Notebooks and whiteboards show here. Start one above to draw by hand and add live figures." /></div>
        : <div className="mt-4"><EmptyState icon="document" title="Nothing here yet" body="Your first note can be a question, a lecture outline or a thought worth keeping." action={<button type="button" onClick={() => createNote()} className={buttonPrimary}>Write a note</button>} /></div>}
    </section> : null}
    <section aria-labelledby="spaces-heading" className="mt-12 min-w-0">
      <div className="flex items-center justify-between gap-4">
        <h2 id="spaces-heading" className="font-display text-[1.6rem] font-normal tracking-[-0.03em] text-foreground">Spaces</h2>
        <div className="flex items-center gap-2">
          {home.topSpaces.length ? (
            <SelectToggleButton
              active={spaceSelection.active}
              onToggle={() => (spaceSelection.active ? spaceSelection.clear() : spaceSelection.enter())}
            />
          ) : null}
          {showSeeAll(home.spacesTotal) ? <button type="button" onClick={() => navigate('spaces')} className="min-h-11 rounded-lg px-3 text-sm font-medium text-button hover:bg-surface">See all</button> : null}
          <NewSpaceKey onClick={home.newSpace} />
        </div>
      </div>
      <div className="mt-3">
        <BulkActionBar
          selection={spaceSelection}
          totalCount={home.topSpaces.length}
          deleteLabel="Delete Spaces"
          busy={spaceBulkBusy}
          error={spaceBulkError}
          onClearError={() => setSpaceBulkError(null)}
          onRequestDelete={() => setConfirmSpaceBulk(true)}
        />
      </div>
      <ul className="mt-2 grid grid-cols-1 items-end justify-items-center gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {home.topSpaces.map((space, index) => (
          <li key={space.id} className="flex w-full min-w-0 justify-center">
            <SpaceFolder
              space={space}
              appearDelay={index * 140}
              selected={spaceSelection.isSelected(space.id)}
              selectionActive={spaceSelection.active}
              onToggleSelect={(shiftKey) => spaceSelection.toggle(space.id, shiftKey)}
            />
          </li>
        ))}
      </ul>
    </section>
    <ConfirmDialog
      open={deleteState.phase !== 'idle'}
      onClose={() => dispatchDelete({ type: 'CANCEL' })}
      destructive
      confirmLabel={DELETE_NOTE_COPY.confirmLabel}
      title={deleteNoteTitle(deleteState.phase === 'idle' ? '' : deleteState.target.title)}
      body={DELETE_NOTE_COPY.body}
      onConfirm={() => { void onConfirmDelete() }}
    />
    <ConfirmDialog
      open={confirmRecentBulk}
      onClose={() => { if (!recentBulkBusy) setConfirmRecentBulk(false) }}
      destructive
      confirmLabel={recentBulkBusy ? 'Moving…' : 'Move to Trash'}
      title={`Move ${selectedRecentItems.length} ${selectedRecentItems.length === 1 ? 'item' : 'items'} to Trash?`}
      body="Deleted notes and boards stay in Trash for 30 days, and you can restore them any time from Settings → Trash."
      onConfirm={() => { void onConfirmRecentBulk() }}
    />
    <ConfirmDialog
      open={confirmSpaceBulk}
      onClose={() => { if (!spaceBulkBusy) setConfirmSpaceBulk(false) }}
      destructive
      confirmLabel={spaceBulkBusy ? 'Deleting…' : 'Delete Spaces'}
      title={`Delete ${selectedTopSpaces.length} ${selectedTopSpaces.length === 1 ? 'Space' : 'Spaces'}?`}
      body="Notes inside these Spaces become standalone; nothing else is deleted. Linked Library sources stay in your Library."
      onConfirm={() => { void onConfirmSpaceBulk() }}
    />
  </PageFrame>
}

export function NotesView() {
  const user = useCurrentUser()
  const { notes, status: notesStatus, createNote, deleteNote } = useNotes()
  const { boards, createBoard, trashBoard } = useBoards()
  const { shared, leaveSharedNote } = useSharedNotes()
  const { spaces, addNoteToSpace } = useSpaces()
  const { navigate, openBoard } = useNavigation()
  const { openShareDialog } = useSharing()
  const noteIntent = useNoteIntent()
  const [viewMode, setViewMode] = useViewMode('incantly:view:notes', 'list')
  const [query, setQuery] = useState('')
  const [movingNote, setMovingNote] = useState<NoteRecord | null>(null)
  const [movingNoteId, setMovingNoteId] = useState<string | null>(null)
  const [assignedSpaces, setAssignedSpaces] = useState<Record<string, string>>({})
  const [deleteState, dispatchDelete] = useReducer(confirmTargetReducer<NoteRecord>, { phase: 'idle' })
  const [removeSharedState, dispatchRemoveShared] = useReducer(confirmTargetReducer<SharedWithMeItemDto>, { phase: 'idle' })
  const onNewNote = () => createNote()
  const activeSpaces = spaces.filter((space) => space.status === 'ACTIVE')
  const resolvedSpaceId = (note: NoteRecord) => assignedSpaces[note.id] ?? note.spaceId
  const moveTargets = movingNote
    ? activeSpaces.filter((space) => space.id !== resolvedSpaceId(movingNote))
    : activeSpaces
  const onConfirmDelete = async () => {
    if (deleteState.phase !== 'confirming') return
    const target = deleteState.target
    dispatchDelete({ type: 'SUBMIT' })
    try {
      await deleteNote(target.id)
    } finally {
      dispatchDelete({ type: 'DONE' })
    }
  }
  const onConfirmRemoveShared = async () => {
    if (removeSharedState.phase !== 'confirming') return
    const target = removeSharedState.target
    dispatchRemoveShared({ type: 'SUBMIT' })
    try {
      await leaveSharedNote(target.note.id, target.id)
    } finally {
      dispatchRemoveShared({ type: 'DONE' })
    }
  }
  const ownIds = new Set(notes.map((note) => note.id))
  const ownerInitial = (displayName(user).trim()[0] ?? 'M').toUpperCase()
  type AllNotesEntry =
    | {
        entryKind: 'note'
        id: string
        title: string
        updatedAt: number
        spaceId: string | null
        owner: NoteOwnerInfo
        note: NoteRecord
        sharedGrant: SharedWithMeItemDto | null
      }
    | {
        entryKind: 'board'
        id: string
        title: string
        updatedAt: number
        spaceId: string | null
        owner: NoteOwnerInfo
        board: (typeof boards)[number]
      }
  const entries: AllNotesEntry[] = [
    ...notes.map((note): AllNotesEntry => ({
      entryKind: 'note',
      id: note.id,
      title: note.title || 'Untitled note',
      updatedAt: note.updatedAt,
      spaceId: resolvedSpaceId(note),
      owner: { label: 'me', initial: ownerInitial, avatarUrl: null },
      note,
      sharedGrant: null,
    })),
    ...boards.map((board): AllNotesEntry => ({
      entryKind: 'board',
      id: board.id,
      title: board.title || (board.kind === 'notebook' ? 'Untitled notebook' : 'Untitled whiteboard'),
      updatedAt: board.updatedAt,
      spaceId: board.spaceId,
      owner: { label: 'me', initial: ownerInitial, avatarUrl: null },
      board,
    })),
    ...shared
      .filter((item) => !ownIds.has(item.note.id))
      .map((item): AllNotesEntry => {
        const ownerObj = item.note.owner as typeof item.note.owner & { email?: string | null }
        const note: NoteRecord = {
          id: item.note.id,
          title: item.note.title,
          updatedAt: Date.parse(item.note.updatedAt) || 0,
          spaceId: null,
          currentRevisionId: null,
          shared: true,
        }
        const ownerLabel = ownerObj.email || ownerObj.name || 'Shared user'
        const sharedInitial = ((ownerObj.name || ownerObj.email || 'S').trim()[0] ?? 'S').toUpperCase()
        return {
          entryKind: 'note',
          id: note.id,
          title: note.title || 'Untitled note',
          updatedAt: note.updatedAt,
          spaceId: null,
          owner: { label: ownerLabel, initial: sharedInitial, avatarUrl: ownerObj.avatarUrl ?? null },
          note,
          sharedGrant: item,
        }
      }),
  ].sort((a, b) => b.updatedAt - a.updatedAt)
  const trimmedQuery = query.trim().toLowerCase()
  const filtered = trimmedQuery
    ? entries.filter((entry) => {
        const title = entry.title.toLowerCase()
        const space = (spaceName(spaces, entry.spaceId) ?? '').toLowerCase()
        const kindWord = entry.entryKind === 'board' ? KIND_LABEL[entry.board.kind].toLowerCase() : 'note'
        return title.includes(trimmedQuery) || space.includes(trimmedQuery) || entry.owner.label.toLowerCase().includes(trimmedQuery) || kindWord.includes(trimmedQuery)
      })
    : entries

  const visibleIds = useMemo(() => filtered.map((entry) => entry.id), [filtered])
  const selection = useBulkSelection(visibleIds)
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkError, setBulkError] = useState<string | null>(null)

  const selectedEntries = useMemo(() => {
    const picked = new Set(selection.selectedVisibleIds)
    return filtered.filter((entry) => picked.has(entry.id))
  }, [filtered, selection.selectedVisibleIds])

  const selectedOwnedCount = selectedEntries.filter((e) => e.entryKind === 'board' || !e.sharedGrant).length
  const selectedSharedCount = selectedEntries.length - selectedOwnedCount

  const onConfirmBulkDelete = async () => {
    if (!selectedEntries.length || bulkBusy) return
    setBulkBusy(true)
    setBulkError(null)
    try {
      const { failed } = await runBatched(selectedEntries, (entry) => {
        if (entry.entryKind === 'board') return trashBoard(entry.board.id)
        if (entry.sharedGrant) return leaveSharedNote(entry.note.id, entry.sharedGrant.id)
        return deleteNote(entry.note.id)
      })
      selection.clear()
      if (failed.length) {
        setBulkError(
          `Could not remove ${failed.length} ${failed.length === 1 ? 'item' : 'items'}: ${apiErrorMessage(failed[0]!.error)}`,
        )
      }
    } finally {
      setBulkBusy(false)
      setConfirmBulkDelete(false)
    }
  }

  return <PageFrame wide>
    <PageHeading
      title="Notes"
      subtitle="All your notes, notebooks and whiteboards, newest first."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {filtered.length ? (
            <SelectToggleButton
              active={selection.active}
              onToggle={() => (selection.active ? selection.clear() : selection.enter())}
            />
          ) : null}
          <div
            role="group"
            aria-label="Notes layout"
            className="inline-flex min-h-11 items-center rounded-[0.625rem] border border-default bg-surface p-1"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              aria-label="List view"
              title="List view"
              onClick={() => setViewMode('list')}
              className={`grid size-9 place-items-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                viewMode === 'list' ? 'bg-raised text-foreground shadow-2xs' : 'text-muted hover:text-foreground'
              }`}
            >
              <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
              </svg>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'grid'}
              aria-label="Grid view"
              title="Grid view"
              onClick={() => setViewMode('grid')}
              className={`grid size-9 place-items-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                viewMode === 'grid' ? 'bg-raised text-foreground shadow-2xs' : 'text-muted hover:text-foreground'
              }`}
            >
              <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
                <rect x="3.5" y="3.5" width="5" height="5" rx="1" />
                <rect x="11.5" y="3.5" width="5" height="5" rx="1" />
                <rect x="3.5" y="11.5" width="5" height="5" rx="1" />
                <rect x="11.5" y="11.5" width="5" height="5" rx="1" />
              </svg>
            </button>
          </div>
          <SplitButton
            label="New note"
            icon="plus"
            onClick={onNewNote}
            menuLabel="More ways to create"
            items={[
              { label: 'New notebook', icon: 'journal', onSelect: () => createBoard('notebook') },
              { label: 'New whiteboard', icon: 'board', onSelect: () => createBoard('whiteboard') },
            ]}
          />
        </div>
      }
    />
    <div className="mt-6">
      {entries.length ? (
        <div className="relative mb-6 max-w-md">
          <AppIcon
            name="search"
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search notes, owners or Spaces…"
            aria-label="Search notes"
            className="min-h-11 w-full rounded-xl border border-default bg-raised pl-10 pr-9 text-sm text-foreground placeholder:text-subtle transition-colors focus:border-button focus:outline-none focus:ring-2 focus:ring-button/20 [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-surface hover:text-foreground"
            >
              <AppIcon name="close" className="size-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}
      {notesStatus.loading ? <ListSkeleton rows={6} label="Loading notes" />
        : notesStatus.error ? <ErrorState message={apiErrorMessage(notesStatus.error)} onRetry={notesStatus.retry} />
        : entries.length ? (
          filtered.length ? <>
            <BulkActionBar
              selection={selection}
              totalCount={filtered.length}
              deleteLabel="Move to Trash"
              busy={bulkBusy}
              error={bulkError}
              onClearError={() => setBulkError(null)}
              onRequestDelete={() => setConfirmBulkDelete(true)}
            />
            {viewMode === 'grid' ? (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {filtered.map((entry) => {
                  if (entry.entryKind === 'board') {
                    const { board } = entry
                    return (
                      <li key={board.id} className="min-w-0">
                        <GlassFile
                          id={board.id}
                          name={entry.title}
                          meta={[KIND_LABEL[board.kind], spaceName(spaces, board.spaceId), `Edited ${updatedLabel(board.updatedAt)}`].filter(Boolean).join(' · ')}
                          icon={KIND_ICON[board.kind]}
                          art={board.kind === 'notebook' ? 'lines' : 'dots'}
                          picture={board.thumbnailRevision != null ? boardThumbnailUrl(board.id, board.thumbnailRevision) : null}
                          onOpen={() => openBoard(board.id)}
                          selected={selection.isSelected(board.id)}
                          selectionActive={selection.active}
                          onToggleSelect={(shiftKey) => selection.toggle(board.id, shiftKey)}
                          actions={
                            <ActionMenu
                              label={`Actions for ${entry.title}`}
                              items={[{ label: 'Move to Trash', icon: 'trash', destructive: true, onSelect: () => void trashBoard(board.id).catch(() => {}) }]}
                            />
                          }
                        />
                      </li>
                    )
                  }
                  const { note, owner, sharedGrant } = entry
                  const currentSpaceId = resolvedSpaceId(note)
                  const hasMoveTargets = activeSpaces.some((item) => item.id !== currentSpaceId)
                  return (
                    <li key={note.id} className="min-w-0">
                      <GlassFile
                        id={note.id}
                        name={note.title || 'Untitled note'}
                        meta={[owner.label, spaceName(spaces, currentSpaceId), `Edited ${updatedLabel(note.updatedAt)}`].filter(Boolean).join(' · ')}
                        icon={KIND_ICON.note}
                        onOpen={() => navigate(`note:${note.id}`)}
                        intent={noteIntent(note.id)}
                        badge={note.shared ? <SharedBadge /> : null}
                        selected={selection.isSelected(note.id)}
                        selectionActive={selection.active}
                        onToggleSelect={(shiftKey) => selection.toggle(note.id, shiftKey)}
                        actions={
                          <NoteRowMenu
                            note={note}
                            onMoveToSpace={sharedGrant ? undefined : () => setMovingNote(note)}
                            moveDisabled={movingNoteId === note.id || !hasMoveTargets}
                            moveHint={!activeSpaces.length ? 'No Spaces yet' : !hasMoveTargets ? 'No other Spaces' : undefined}
                            onShare={() => openShareDialog(note.id)}
                            onRequestDelete={() =>
                              sharedGrant
                                ? dispatchRemoveShared({ type: 'OPEN', target: sharedGrant })
                                : dispatchDelete({ type: 'OPEN', target: note })
                            }
                          />
                        }
                      />
                    </li>
                  )
                })}
              </ul>
            ) : (
              <div>
                <div className="hidden grid-cols-[1.5rem_minmax(0,2fr)_minmax(9rem,1fr)_minmax(8rem,0.8fr)_2.75rem] items-center gap-4 px-3 pb-2.5 text-xs font-semibold uppercase tracking-[0.06em] text-subtle sm:grid md:grid-cols-[1.5rem_minmax(0,1.8fr)_minmax(10rem,1.2fr)_minmax(8rem,0.9fr)_minmax(6.5rem,0.7fr)_2.75rem]">
                  <SelectionCheckbox
                    checked={selection.allSelected}
                    indeterminate={selection.someSelected}
                    onToggle={() => selection.toggleAll()}
                    label={selection.allSelected ? 'Deselect all notes' : 'Select all notes'}
                    alwaysVisible
                  />
                  <span>Name</span>
                  <span className="hidden md:block">Owner</span>
                  <span>Space</span>
                  <span>Updated</span>
                  <span className="sr-only">Actions</span>
                </div>
                <ul className="divide-y divide-default/60">
                  {filtered.map((entry) => {
                    const space = spaces.find((item) => item.id === entry.spaceId)
                    const updated = updatedLabel(entry.updatedAt)
                    const isChecked = selection.isSelected(entry.id)
                    if (entry.entryKind === 'board') {
                      const { board, owner } = entry
                      return (
                        <li
                          key={board.id}
                          className={`group grid grid-cols-[1.5rem_minmax(0,1fr)_2.75rem] items-center gap-4 px-3 transition-colors sm:grid-cols-[1.5rem_minmax(0,2fr)_minmax(9rem,1fr)_minmax(8rem,0.8fr)_2.75rem] md:grid-cols-[1.5rem_minmax(0,1.8fr)_minmax(10rem,1.2fr)_minmax(8rem,0.9fr)_minmax(6.5rem,0.7fr)_2.75rem] ${
                            isChecked ? 'bg-button/[0.08]' : 'hover:bg-surface/60'
                          }`}
                        >
                          <SelectionCheckbox
                            checked={isChecked}
                            alwaysVisible={selection.active}
                            onToggle={(shiftKey) => selection.toggle(board.id, shiftKey)}
                            label={`${isChecked ? 'Deselect' : 'Select'} ${entry.title}`}
                          />
                          <button
                            type="button"
                            onClick={(event) => {
                              if (selection.active) {
                                selection.toggle(board.id, event.shiftKey)
                                return
                              }
                              openBoard(board.id)
                            }}
                            className="flex min-h-[4rem] min-w-0 items-center gap-3 py-3 text-left"
                          >
                            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-muted">
                              <AppIcon name={KIND_ICON[board.kind]} className="size-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className="truncate text-sm font-medium text-foreground">{entry.title}</span>
                                <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">{KIND_LABEL[board.kind]}</span>
                              </span>
                              <span className="mt-0.5 block truncate text-xs text-muted md:hidden">
                                {[owner.label, space?.name, `Updated ${updated}`].filter(Boolean).join(' · ')}
                              </span>
                            </span>
                          </button>

                          <div className="hidden min-w-0 md:block">
                            <OwnerCell owner={owner} />
                          </div>

                          <div className="hidden min-w-0 sm:block">
                            {space ? (
                              <span className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-surface px-2.5 py-1 text-xs text-muted">
                                <SpaceGlyph icon={space.icon} size="sm" />
                                <span className="truncate">{space.name}</span>
                              </span>
                            ) : (
                              <span className="text-xs text-subtle">—</span>
                            )}
                          </div>

                          <div className="hidden truncate text-xs text-muted sm:block">
                            {updated}
                          </div>

                          <div className="flex justify-end">
                            <ActionMenu
                              label={`Actions for ${entry.title}`}
                              items={[{ label: 'Move to Trash', icon: 'trash', destructive: true, onSelect: () => void trashBoard(board.id).catch(() => {}) }]}
                            />
                          </div>
                        </li>
                      )
                    }
                    const { note, owner, sharedGrant } = entry
                    const currentSpaceId = resolvedSpaceId(note)
                    const hasMoveTargets = activeSpaces.some((item) => item.id !== currentSpaceId)
                    const title = note.title || 'Untitled note'
                    return (
                      <li
                        key={note.id}
                        className={`group grid grid-cols-[1.5rem_minmax(0,1fr)_2.75rem] items-center gap-4 px-3 transition-colors sm:grid-cols-[1.5rem_minmax(0,2fr)_minmax(9rem,1fr)_minmax(8rem,0.8fr)_2.75rem] md:grid-cols-[1.5rem_minmax(0,1.8fr)_minmax(10rem,1.2fr)_minmax(8rem,0.9fr)_minmax(6.5rem,0.7fr)_2.75rem] ${
                          isChecked ? 'bg-button/[0.08]' : 'hover:bg-surface/60'
                        }`}
                      >
                        <SelectionCheckbox
                          checked={isChecked}
                          alwaysVisible={selection.active}
                          onToggle={(shiftKey) => selection.toggle(note.id, shiftKey)}
                          label={`${isChecked ? 'Deselect' : 'Select'} ${title}`}
                        />
                        <button
                          type="button"
                          onClick={(event) => {
                            if (selection.active) {
                              selection.toggle(note.id, event.shiftKey)
                              return
                            }
                            navigate(`note:${note.id}`)
                          }}
                          {...(selection.active ? {} : noteIntent(note.id))}
                          className="flex min-h-[4rem] min-w-0 items-center gap-3 py-3 text-left"
                        >
                          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-muted">
                            <AppIcon name="document" className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-sm font-medium text-foreground">{title}</span>
                              {note.shared ? <SharedBadge /> : null}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted md:hidden">
                              {[owner.label, space?.name, `Updated ${updated}`].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </button>

                        <div className="hidden min-w-0 md:block">
                          <OwnerCell owner={owner} />
                        </div>

                        <div className="hidden min-w-0 sm:block">
                          {space ? (
                            <span className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-surface px-2.5 py-1 text-xs text-muted">
                              <SpaceGlyph icon={space.icon} size="sm" />
                              <span className="truncate">{space.name}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-subtle">—</span>
                          )}
                        </div>

                        <div className="hidden truncate text-xs text-muted sm:block">
                          {updated}
                        </div>

                        <div className="flex justify-end">
                          <NoteRowMenu
                            note={note}
                            onMoveToSpace={sharedGrant ? undefined : () => setMovingNote(note)}
                            moveDisabled={movingNoteId === note.id || !hasMoveTargets}
                            moveHint={!activeSpaces.length ? 'No Spaces yet' : !hasMoveTargets ? 'No other Spaces' : undefined}
                            onShare={() => openShareDialog(note.id)}
                            onRequestDelete={() =>
                              sharedGrant
                                ? dispatchRemoveShared({ type: 'OPEN', target: sharedGrant })
                                : dispatchDelete({ type: 'OPEN', target: note })
                            }
                          />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
            {notesStatus.hasMore && !trimmedQuery ? <div className="mt-4 flex justify-center"><button type="button" onClick={notesStatus.loadMore} disabled={notesStatus.loadingMore} className={buttonSecondary}>{notesStatus.loadingMore ? 'Loading…' : 'Load more notes'}</button></div> : null}
          </> : (
            <EmptyState
              icon="search"
              title="No matching notes"
              body={`No notes or Spaces matched “${query.trim()}”.`}
              action={<button type="button" onClick={() => setQuery('')} className={buttonSecondary}>Clear search</button>}
            />
          )
        ) : <EmptyState icon="document" title="No notes yet" body="Write your first note, then organize it into a Space whenever you like." action={<button type="button" onClick={onNewNote} className={buttonPrimary}>New note</button>} />}
    </div>
    <PickerDialog
      open={movingNote !== null}
      onClose={() => setMovingNote(null)}
      title={`Move “${movingNote?.title || 'Untitled note'}”`}
      description="A note belongs to one Space. Pick the Space you want to move it to."
      items={moveTargets}
      empty={activeSpaces.length ? 'This note is already in your only active Space.' : 'Create a Space first to move notes into it.'}
      render={(space) => (
        <>
          <SpaceGlyph icon={space.icon} size="sm" />
          <span className="min-w-0 flex-1 truncate text-sm text-foreground">{space.name}</span>
        </>
      )}
      onPick={(space) => {
        if (!movingNote) return
        const target = movingNote
        setMovingNoteId(target.id)
        void addNoteToSpace(space.id, target.id)
          .then(() => {
            setAssignedSpaces((current) => ({ ...current, [target.id]: space.id }))
          })
          .catch(() => {})
          .finally(() => {
            setMovingNoteId((current) => (current === target.id ? null : current))
          })
      }}
    />
    <ConfirmDialog
      open={deleteState.phase !== 'idle'}
      onClose={() => dispatchDelete({ type: 'CANCEL' })}
      destructive
      confirmLabel={DELETE_NOTE_COPY.confirmLabel}
      title={deleteNoteTitle(deleteState.phase === 'idle' ? '' : deleteState.target.title)}
      body={DELETE_NOTE_COPY.body}
      onConfirm={() => { void onConfirmDelete() }}
    />
    <ConfirmDialog
      open={removeSharedState.phase !== 'idle'}
      onClose={() => dispatchRemoveShared({ type: 'CANCEL' })}
      destructive
      confirmLabel={LEAVE_SHARED_NOTE_COPY.confirmLabel}
      title={leaveSharedNoteTitle(removeSharedState.phase === 'idle' ? '' : removeSharedState.target.note.title)}
      body={LEAVE_SHARED_NOTE_COPY.body}
      onConfirm={() => { void onConfirmRemoveShared() }}
    />
    <ConfirmDialog
      open={confirmBulkDelete}
      onClose={() => { if (!bulkBusy) setConfirmBulkDelete(false) }}
      destructive
      confirmLabel={bulkBusy ? 'Moving…' : selectedOwnedCount > 0 ? 'Move to Trash' : 'Remove'}
      title={
        selectedOwnedCount > 0
          ? `Move ${selectedEntries.length} ${selectedEntries.length === 1 ? 'item' : 'items'} to Trash?`
          : `Remove ${selectedSharedCount} shared ${selectedSharedCount === 1 ? 'note' : 'notes'}?`
      }
      body={
        selectedOwnedCount > 0 && selectedSharedCount > 0
          ? `${selectedOwnedCount} owned ${selectedOwnedCount === 1 ? 'item' : 'items'} will move to Trash for 30 days. ${selectedSharedCount} shared ${selectedSharedCount === 1 ? 'note' : 'notes'} will be removed from your list without deleting the owner’s copy.`
          : selectedOwnedCount > 0
            ? 'Deleted notes and boards stay in Trash for 30 days, and you can restore them any time from Settings → Trash.'
            : 'These shared notes will be removed from your list. The owners’ copies won’t be deleted.'
      }
      onConfirm={() => { void onConfirmBulkDelete() }}
    />
  </PageFrame>
}
