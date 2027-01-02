'use client'

import { useEffect, useMemo, useState } from 'react'
import { AppIcon, type IconName } from '../AppIcon'
import { apiErrorMessage } from '../../../lib/api/errors'
import type { SpaceSourceLinkDto } from '../../../lib/api/spaces'
import type { SourceRecord, SourceStatus, SpaceRecord } from './model'
import { priorityLabel, priorityPresets, sourceKindMeta } from './model'
import { PickerDialog, SpaceFormDialog, type SpaceDraft } from './dialogs'
import { SpaceShareDialog } from './SpaceShareDialog'
import { listSharedSpaces, type SharedSpaceSummaryDto } from '../../../lib/api/collabStudy'
import { UserAvatar } from './UserAvatar'
import { updateSpaceBody, useSpaceActions, useSpaceNotes, useSpaceSources } from './useSpaces'
import { BulkActionBar, SelectToggleButton, SelectionCheckbox, runBatched, useBulkSelection } from './bulkSelection'
import { useCurrentUser } from '../SessionGate'
import { displayName } from '../../../lib/identity'
import { useLibrary } from '@/hooks/use-library'
import { useNavigation } from '@/hooks/use-navigation'
import { useNoteIntent } from '@/hooks/use-note-prefetch'
import { useNotes } from '@/hooks/use-notes'
import { useSpaces } from '@/hooks/use-spaces'
import { useViewMode } from '@/hooks/use-view-mode'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'
import { useSpaceDropTarget } from '@/hooks/use-source-drag'
import { useMakeFlashcards } from '@/hooks/use-make-flashcards'
import { useRetryFailedDeck } from '@/hooks/use-flashcards'
import { useSpaceStudy, type SpaceStudyValue } from '@/hooks/use-space-study'
import type { Artifact } from '../../../lib/api/artifacts'
import { STUDY_COLUMNS, studyStatus, studyTypeMeta, type StudyStatus } from './studyModel'
import { StatusIcon, type StatusIconState } from './StatusIcon'
import { NewSpaceKey, SpaceFolder } from './SpaceFolder'
import { GlassFolder } from './GlassFolder'
import { coverArt, hashString } from './glassArtModel'
import { boardRows } from './boardModel'
import { BoardPicture, GlassFile } from './GlassFile'
import { SourceGlassFile } from './SourceGlassFile'
import { boardThumbnailUrl } from '../../../lib/api/boards'
import { useBoards } from '@/hooks/use-boards'
import { KIND_ICON, KIND_LABEL, SPACE_NOTE_SORTS, nextSort, shortDate, sortSourceLinks, sortSpaceNotes, type SortDirection, type SpaceNoteSort } from './homeModel'

/** Sources table columns: select, name, type, use by default, priority, date linked, menu. */
const SOURCE_COLUMNS = 'grid grid-cols-[1.5rem_minmax(0,1fr)_2.75rem] items-center gap-3 sm:grid-cols-[1.5rem_minmax(0,1fr)_7rem_9rem_2.75rem] md:grid-cols-[1.5rem_minmax(0,1fr)_7rem_9rem_9rem_2.75rem] lg:grid-cols-[1.5rem_minmax(0,1fr)_7rem_8rem_9rem_9rem_2.75rem]'

function nextSourceSort(current: { by: 'name' | 'created'; dir: SortDirection }, by: 'name' | 'created'): { by: 'name' | 'created'; dir: SortDirection } {
  const next = nextSort({ by: current.by === 'created' ? 'created' : 'name', dir: current.dir }, by)
  return { by, dir: next.dir }
}

/** A column title that sorts the list; the active one shows a round arrow badge for its direction. */
function SortHeader({ label, active, dir, onClick }: { label: string; active: boolean; dir: SortDirection; onClick: () => void }) {
  return <button type="button" role="columnheader" aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={onClick}
    className={`group inline-flex min-h-11 items-center gap-1.5 rounded-lg text-left text-sm transition-colors ${active ? 'font-medium text-foreground' : 'text-muted hover:text-foreground'}`}>
    {label}
    <span className={`grid size-7 place-items-center rounded-full transition-colors ${active ? 'bg-button/15 text-button' : 'text-transparent group-hover:text-subtle'}`}>
      <AppIcon name="arrowUp" className={`size-4 transition-transform ${active && dir === 'desc' ? 'rotate-180' : ''}`} />
    </span>
  </button>
}
import { ActionMenu, ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageFrame, PageHeading, SpaceGlyph, SplitButton, StatusChip, Tabs, ViewModeToggle, buttonPrimary, buttonQuiet, buttonSecondary } from './ui'
import { Select } from '@/components/product/workspace/Select'

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
export function updatedLabel(time: number) {
  const minutes = Math.round((time - Date.now()) / 60000)
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour')
  return relative.format(Math.round(hours / 24), 'day')
}

export function SpacesView() {
  const userId = useCurrentUser().id
  const { spaces, status: listStatus } = useSpaces()
  const actions = useSpaceActions(userId)
  const { navigate } = useNavigation()
  const { openDialog } = useWorkspaceUI()
  const onNewSpace = () => openDialog('space')
  const [status, setStatus] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE')
  const [viewMode, setViewMode] = useViewMode('incantly:view:spaces', 'grid')
  const [query, setQuery] = useState('')
  const [sharedSpaces, setSharedSpaces] = useState<SharedSpaceSummaryDto[]>([])
  const statusSpaces = spaces.filter((space) => space.status === status)
  const trimmedQuery = query.trim().toLowerCase()
  const listed = useMemo(() => {
    if (!trimmedQuery) return statusSpaces
    return statusSpaces.filter(
      (space) =>
        space.name.toLowerCase().includes(trimmedQuery) ||
        (space.description?.toLowerCase().includes(trimmedQuery) ?? false),
    )
  }, [statusSpaces, trimmedQuery])
  const filteredSharedSpaces = useMemo(() => {
    if (!trimmedQuery) return sharedSpaces
    return sharedSpaces.filter(
      (shared) =>
        shared.space.name.toLowerCase().includes(trimmedQuery) ||
        (shared.space.description?.toLowerCase().includes(trimmedQuery) ?? false) ||
        shared.space.owner.name.toLowerCase().includes(trimmedQuery),
    )
  }, [sharedSpaces, trimmedQuery])

  useEffect(() => {
    let active = true
    listSharedSpaces()
      .then((res) => {
        if (active) setSharedSpaces(res.items)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [userId])

  const listedIds = useMemo(() => listed.map((space) => space.id), [listed])
  const selection = useBulkSelection(listedIds)
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkError, setBulkError] = useState<string | null>(null)

  const selectedSpaces = useMemo(() => {
    const picked = new Set(selection.selectedVisibleIds)
    return listed.filter((space) => picked.has(space.id))
  }, [listed, selection.selectedVisibleIds])

  const onConfirmBulkDelete = async () => {
    if (!selectedSpaces.length || bulkBusy) return
    setBulkBusy(true)
    setBulkError(null)
    try {
      const { failed } = await runBatched(selectedSpaces, (space) =>
        actions.remove.mutateAsync(space.id),
      )
      selection.clear()
      if (failed.length) {
        setBulkError(
          `Could not delete ${failed.length} ${failed.length === 1 ? 'Space' : 'Spaces'}: ${apiErrorMessage(failed[0]!.error)}`,
        )
      }
    } finally {
      setBulkBusy(false)
      setConfirmBulkDelete(false)
    }
  }

  return <PageFrame wide>
    <PageHeading
      title="Spaces"
      subtitle="Each Space gathers the notes and Library sources for one course, topic or project."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {listed.length ? (
            <SelectToggleButton
              active={selection.active}
              onToggle={() => (selection.active ? selection.clear() : selection.enter())}
            />
          ) : null}
          <ViewModeToggle value={viewMode} onChange={setViewMode} label="Spaces layout" />
          <NewSpaceKey onClick={onNewSpace} />
        </div>
      }
    />
    <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <Tabs label="Space status" value={status} onChange={(next) => { setStatus(next); selection.clear() }} tabs={[{ id: 'ACTIVE', label: 'Active', count: spaces.filter((s) => s.status === 'ACTIVE').length }, { id: 'ARCHIVED', label: 'Archived', count: spaces.filter((s) => s.status === 'ARCHIVED').length }]} />
      <div className="relative w-full sm:max-w-xs">
        <AppIcon name="search" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={status === 'ARCHIVED' ? 'Search archived Spaces…' : 'Search Spaces…'}
          aria-label={status === 'ARCHIVED' ? 'Search archived Spaces' : 'Search Spaces'}
          className="h-10 w-full rounded-xl border border-default bg-surface pl-10 pr-9 text-sm text-foreground placeholder:text-subtle focus:border-focus focus:outline-none"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-raised hover:text-foreground"
          >
            <AppIcon name="close" className="size-3.5" />
          </button>
        ) : null}
      </div>
    </div>
    <div className="mt-6">
      <BulkActionBar
        selection={selection}
        totalCount={listed.length}
        deleteLabel="Delete Spaces"
        busy={bulkBusy}
        error={bulkError}
        onClearError={() => setBulkError(null)}
        onRequestDelete={() => setConfirmBulkDelete(true)}
      />
      {listStatus.loading ? <ListSkeleton rows={3} label="Loading Spaces" />
        : listStatus.error ? <ErrorState message={apiErrorMessage(listStatus.error)} onRetry={listStatus.retry} />
        : listed.length ? (
          viewMode === 'list' ? (
            <div>
              <div className="hidden grid-cols-[1.5rem_minmax(0,2fr)_minmax(8rem,1fr)_1.25rem] items-center gap-4 px-3 pb-2.5 text-xs font-semibold uppercase tracking-[0.06em] text-subtle sm:grid">
                <SelectionCheckbox
                  checked={selection.allSelected}
                  indeterminate={selection.someSelected}
                  onToggle={() => selection.toggleAll()}
                  label={selection.allSelected ? 'Deselect all Spaces' : 'Select all Spaces'}
                  alwaysVisible
                />
                <span>Name</span>
                <span>Updated</span>
                <span className="sr-only">Open</span>
              </div>
              <ul className="divide-y divide-default/60">
                {listed.map((space) => {
                  const isChecked = selection.isSelected(space.id)
                  return (
                    <li
                      key={space.id}
                      className={`group grid grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-4 px-3 transition-colors ${
                        isChecked ? 'bg-button/[0.08]' : 'hover:bg-surface/60'
                      }`}
                    >
                      <SelectionCheckbox
                        checked={isChecked}
                        alwaysVisible={selection.active}
                        onToggle={(shiftKey) => selection.toggle(space.id, shiftKey)}
                        label={`${isChecked ? 'Deselect' : 'Select'} ${space.name}`}
                      />
                      <button
                        type="button"
                        onClick={(event) => {
                          if (selection.active) {
                            selection.toggle(space.id, event.shiftKey)
                            return
                          }
                          navigate(`space:${space.id}`)
                        }}
                        className="grid min-h-[4.25rem] w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-4 py-3 text-left sm:grid-cols-[minmax(0,2fr)_minmax(8rem,1fr)_1.25rem]"
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <SpaceGlyph icon={space.icon} size="md" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-foreground">{space.name}</span>
                            {space.description ? <span className="mt-0.5 block truncate text-xs text-muted">{space.description}</span> : null}
                          </span>
                        </span>
                        <span className="hidden truncate text-xs text-muted sm:block">Updated {updatedLabel(space.updatedAt)}</span>
                        <AppIcon name="chevron" className="size-4 shrink-0 text-subtle" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : (
            <ul className="grid grid-cols-1 items-end justify-items-center gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {listed.map((space, index) => (
                <li key={space.id} className="flex w-full min-w-0 justify-center">
                  <SpaceFolder
                    space={space}
                    appearDelay={Math.min(index, 5) * 140}
                    selected={selection.isSelected(space.id)}
                    selectionActive={selection.active}
                    onToggleSelect={(shiftKey) => selection.toggle(space.id, shiftKey)}
                  />
                </li>
              ))}
            </ul>
          )
        ) : trimmedQuery
        ? <EmptyState icon="search" title={`No ${status === 'ARCHIVED' ? 'archived ' : ''}Spaces match “${query.trim()}”`} action={<button type="button" onClick={() => setQuery('')} className={buttonSecondary}>Clear search</button>} />
        : status === 'ACTIVE'
        ? <EmptyState icon="space" title="No Spaces yet" body="Create a Space for a course, topic or project, then add notes and Library sources to it." action={<button type="button" onClick={onNewSpace} className={buttonPrimary}><AppIcon name="plus" className="size-4" />New Space</button>} />
        : <EmptyState icon="archive" title="No archived Spaces" body="Archived Spaces stay readable and can be restored any time." />}
    </div>
    {status === 'ACTIVE' && filteredSharedSpaces.length > 0 ? (
      <section className="mt-12" aria-label="Shared Spaces">
        <div className="mb-4 flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-subtle">
            Shared with you
          </h2>
          <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">
            {filteredSharedSpaces.length}
          </span>
        </div>
        {viewMode === 'list' ? (
          <ul className="divide-y divide-default/60 border-y border-default">
            {filteredSharedSpaces.map((shared) => (
              <li key={shared.grantId} className="flex items-center justify-between gap-3 px-3 py-3 transition-colors hover:bg-surface/60">
                <button
                  type="button"
                  onClick={() => navigate(`space:${shared.space.id}`)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <SpaceGlyph icon={shared.space.icon} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">{shared.space.name}</span>
                      <span
                        className="inline-flex size-5 items-center justify-center rounded-full bg-[#2B62D9]/15 text-[#2B62D9] dark:text-[#7BA7FF]"
                        title={`Shared by ${shared.space.owner.name}`}
                        aria-label="Shared"
                      >
                        <AppIcon name="link" className="size-3" />
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                      <UserAvatar seed={shared.space.owner.id} name={shared.space.owner.name} imageUrl={shared.space.owner.avatarUrl} sizeClassName="size-4" />
                      <span className="truncate">{shared.space.owner.name}</span>
                      <span>·</span>
                      <span>{shared.role === 'EDITOR' ? 'Editor' : 'Viewer'}</span>
                    </div>
                  </div>
                </button>
                <AppIcon name="chevron" className="size-4 shrink-0 text-subtle" />
              </li>
            ))}
          </ul>
        ) : (
          <ul className="grid grid-cols-1 items-end justify-items-center gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredSharedSpaces.map((shared, index) => (
              <li
                key={shared.grantId}
                className="relative flex w-full min-w-0 justify-center"
                onClick={(event) => {
                  const target = event.target as HTMLElement | null
                  if (target?.closest('[role="menu"], .gf-key')) return
                  navigate(`space:${shared.space.id}`)
                }}
              >
                <GlassFolder
                  label={shared.space.name}
                  meta={`${shared.space.owner.name} · ${shared.role === 'EDITOR' ? 'Editor' : 'Viewer'}`}
                  art={coverArt(shared.space.id, null)}
                  seed={hashString(shared.space.id) % 997}
                  sheets={[]}
                  action="more"
                  menu={[{ label: 'Open Space', onSelect: () => navigate(`space:${shared.space.id}`) }]}
                  appearDelay={Math.min(index, 5) * 140}
                />
                <div
                  className="pointer-events-none absolute right-4 top-3 z-[4] flex items-center gap-1.5 rounded-full bg-canvas/80 px-2 py-0.5 text-[11px] font-medium text-foreground shadow-sm backdrop-blur-md"
                  title={`Shared by ${shared.space.owner.name}`}
                >
                  <UserAvatar seed={shared.space.owner.id} name={shared.space.owner.name} imageUrl={shared.space.owner.avatarUrl} sizeClassName="size-3.5" />
                  <span>{shared.role === 'EDITOR' ? 'Editor' : 'Viewer'}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    ) : null}
    <ConfirmDialog
      open={confirmBulkDelete}
      onClose={() => { if (!bulkBusy) setConfirmBulkDelete(false) }}
      destructive
      confirmLabel={bulkBusy ? 'Deleting…' : 'Delete Spaces'}
      title={`Delete ${selectedSpaces.length} ${selectedSpaces.length === 1 ? 'Space' : 'Spaces'}?`}
      body="Notes inside these Spaces become standalone; nothing else is deleted. Linked Library sources stay in your Library."
      onConfirm={() => { void onConfirmBulkDelete() }}
    />
  </PageFrame>
}


/** One Space's page. `space` is the Space being shown; everything else comes from the feature contexts. */
export function SpaceView({ space }: { space: SpaceRecord }) {
  const currentUser = useCurrentUser()
  const userId = currentUser.id
  const { notes, createNote, deleteNote } = useNotes()
  const { sources } = useLibrary()
  const { navigate, openNote: onOpenNote, openBoard, openSource, studySpaceId, clearStudy } = useNavigation()
  const { boards, createBoard, updateBoard, trashBoard } = useBoards()
  const noteIntent = useNoteIntent()
  const { openDialog } = useWorkspaceUI()
  const { linkSource } = useSpaces()
  const onCreateNote = (spaceId: string) => createNote({ spaceId })
  // The Add to Library dialog preselects the Space being shown.
  const onAddSource = () => openDialog('source')
  const [tab, setTab] = useState<'notes' | 'sources' | 'study'>(studySpaceId === space.id ? 'study' : 'notes')
  useEffect(() => { clearStudy() }, [clearStudy])
  const [editing, setEditing] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [picking, setPicking] = useState<'note' | 'source' | null>(null)
  const actions = useSpaceActions(userId)
  const spaceNotes = useSpaceNotes(space.id)
  const spaceSources = useSpaceSources(space.id)
  const study = useSpaceStudy(space.id)
  const flashcards = useMakeFlashcards()
  const archived = space.status === 'ARCHIVED'
  // A Library source dragged from the sidebar can be dropped anywhere on the page; then show it landing.
  const drop = useSpaceDropTarget(archived ? undefined : (sourceId) => linkSource(space.id, sourceId), { onLinked: () => setTab('sources'), spaceName: space.name })
  const busy = actions.archive.isPending || actions.restore.isPending || actions.remove.isPending

  const [sort, setSort] = useState<{ by: SpaceNoteSort; dir: SortDirection }>({ by: 'updated', dir: 'desc' })
  const [sourceSort, setSourceSort] = useState<{ by: 'name' | 'created'; dir: SortDirection }>({ by: 'created', dir: 'desc' })
  const [viewMode, setViewMode] = useViewMode('incantly:view:space-detail', 'list')
  const spaceBoards = boardRows(boards, space.id)
  // Notes and boards in one table, sorted together; a board row carries its board.
  const listedNotes = sortSpaceNotes<(typeof spaceNotes.notes)[number] & { board?: undefined } | (typeof spaceBoards)[number]>([...spaceNotes.notes, ...spaceBoards], space.homeNoteId, sort.by, sort.dir)
  const ownerInitial = (displayName(currentUser).trim()[0] ?? 'M').toUpperCase()
  const links = spaceSources.data?.items ?? []
  const linkLimit = spaceSources.data?.limit ?? 200
  const atLinkLimit = links.length >= linkLimit
  const inSpace = new Set(spaceNotes.notes.map((note) => note.id))
  const otherNotes = notes.filter((note) => !inSpace.has(note.id))
  const unlinkedSources = sources.filter((source) => source.status !== 'ARCHIVED' && !links.some((link) => link.sourceId === source.id))

  const sortedLinks = useMemo(() => sortSourceLinks(links, sourceSort.by, sourceSort.dir), [links, sourceSort.by, sourceSort.dir])
  const listedNoteIds = useMemo(() => listedNotes.map((item) => item.id), [listedNotes])
  const noteSelection = useBulkSelection(listedNoteIds)
  const [confirmNotesBulk, setConfirmNotesBulk] = useState(false)
  const [notesBulkBusy, setNotesBulkBusy] = useState(false)
  const [notesBulkError, setNotesBulkError] = useState<string | null>(null)

  const sortedLinkIds = useMemo(() => sortedLinks.map((link) => link.sourceId), [sortedLinks])
  const sourceSelection = useBulkSelection(sortedLinkIds)
  const [confirmSourcesBulk, setConfirmSourcesBulk] = useState(false)
  const [sourcesBulkBusy, setSourcesBulkBusy] = useState(false)
  const [sourcesBulkError, setSourcesBulkError] = useState<string | null>(null)

  const selectedSpaceNotes = useMemo(() => {
    const picked = new Set(noteSelection.selectedVisibleIds)
    return listedNotes.filter((item) => picked.has(item.id))
  }, [listedNotes, noteSelection.selectedVisibleIds])

  const selectedSpaceLinks = useMemo(() => {
    const picked = new Set(sourceSelection.selectedVisibleIds)
    return sortedLinks.filter((link) => picked.has(link.sourceId))
  }, [sortedLinks, sourceSelection.selectedVisibleIds])

  const onConfirmNotesBulk = async () => {
    if (!selectedSpaceNotes.length || notesBulkBusy) return
    setNotesBulkBusy(true)
    setNotesBulkError(null)
    try {
      const { failed } = await runBatched(selectedSpaceNotes, (item) =>
        item.board ? trashBoard(item.board.id) : deleteNote(item.id),
      )
      noteSelection.clear()
      void spaceNotes.refetch()
      if (failed.length) {
        setNotesBulkError(
          `Could not move ${failed.length} ${failed.length === 1 ? 'item' : 'items'} to Trash: ${apiErrorMessage(failed[0]!.error)}`,
        )
      }
    } finally {
      setNotesBulkBusy(false)
      setConfirmNotesBulk(false)
    }
  }

  const onConfirmSourcesBulk = async () => {
    if (!selectedSpaceLinks.length || sourcesBulkBusy) return
    setSourcesBulkBusy(true)
    setSourcesBulkError(null)
    try {
      const { failed } = await runBatched(selectedSpaceLinks, (link) =>
        actions.unlink.mutateAsync({ spaceId: space.id, sourceId: link.sourceId }),
      )
      sourceSelection.clear()
      if (failed.length) {
        setSourcesBulkError(
          `Could not unlink ${failed.length} ${failed.length === 1 ? 'source' : 'sources'}: ${apiErrorMessage(failed[0]!.error)}`,
        )
      }
    } finally {
      setSourcesBulkBusy(false)
      setConfirmSourcesBulk(false)
    }
  }

  async function save(draft: SpaceDraft) {
    const body = updateSpaceBody(space, draft)
    if (Object.keys(body).length) await actions.update.mutateAsync({ spaceId: space.id, body })
  }
  const restoreButton = <button type="button" disabled={busy} onClick={() => actions.restore.mutate(space.id)} className={buttonSecondary}><AppIcon name="restore" className="size-4" />Restore</button>

  return <div {...drop.dropProps} className="relative flex-1">
    {drop.armed ? <div aria-hidden="true" className={`pointer-events-none absolute inset-3 z-10 grid place-items-center rounded-2xl border-2 border-dashed transition-colors motion-reduce:transition-none ${drop.over ? 'border-button bg-raised/90' : 'border-strong bg-raised/60'}`}>
      <span className="flex items-center gap-2 rounded-full bg-raised px-4 py-2 text-sm font-medium text-foreground shadow-sm"><AppIcon name="link" className="size-4" />{drop.over ? `Drop to add to ${space.name}` : `Drag here to add to ${space.name}`}</span>
    </div> : null}
    {drop.busy || drop.feedback ? <p role="status" className={`absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-surface px-3 py-1 text-xs ${drop.feedback?.tone === 'error' ? 'text-danger' : 'text-muted'}`}>{drop.busy ? 'Adding…' : drop.feedback?.text}</p> : null}
    <PageFrame wide>
    {archived ? <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">
      <span className="flex items-center gap-2"><AppIcon name="archive" className="size-4" />This Space is archived and read-only. Restore it to make changes.</span>
      {restoreButton}
    </div> : null}
    <PageHeading eyebrow="Space" icon={<SpaceGlyph icon={space.icon} size="heading" />} title={space.name} subtitle={space.description ?? undefined}
      actions={<>
        {archived ? null : (
          <button
            type="button"
            onClick={() => setSharing(true)}
            className={buttonSecondary}
          >
            <AppIcon name="link" className="size-4" />
            Share
          </button>
        )}
        {archived ? null : <SplitButton label="New note" icon="plus" onClick={() => onCreateNote(space.id)} menuLabel="More ways to add a note"
          items={[
            { label: 'New notebook', icon: 'journal', onSelect: () => createBoard('notebook', { spaceId: space.id }) },
            { label: 'New whiteboard', icon: 'board', onSelect: () => createBoard('whiteboard', { spaceId: space.id }) },
            { label: 'Add existing note', icon: 'document', onSelect: () => { setTab('notes'); setPicking('note') } },
            { label: 'Add new source', icon: 'upload', onSelect: () => { setTab('sources'); onAddSource() }, disabled: atLinkLimit },
            { label: 'Link from Library', icon: 'link', onSelect: () => { setTab('sources'); setPicking('source') }, disabled: atLinkLimit },
            { label: flashcards.making ? 'Making flashcards…' : 'Make flashcards', icon: 'card', onSelect: () => flashcards.makeFlashcards({ kind: 'SPACE', spaceId: space.id, name: space.name }), disabled: !flashcards.canMake || flashcards.making },
          ]} />}
        <ActionMenu label="Space actions" items={[
          ...(archived ? [] : [{ label: 'Edit details', icon: 'edit' as const, onSelect: () => setEditing(true) }]),
          archived ? { label: 'Restore Space', icon: 'restore', onSelect: () => actions.restore.mutate(space.id), disabled: busy } : { label: 'Archive Space', icon: 'archive', onSelect: () => actions.archive.mutate(space.id), disabled: busy },
          { label: 'Delete Space', icon: 'trash', destructive: true, onSelect: () => setConfirmDelete(true), disabled: busy || space.retentionHold, hint: space.retentionHold ? 'Retention hold' : undefined },
        ]} />
      </>} />

    <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
      <Tabs label="Space contents" value={tab} onChange={(next) => { setTab(next); noteSelection.clear(); sourceSelection.clear() }} tabs={[{ id: 'notes', label: 'Notes', count: spaceNotes.isPending ? undefined : spaceNotes.notes.length + spaceBoards.length }, { id: 'sources', label: 'Sources', count: spaceSources.isPending ? undefined : links.length }, { id: 'study', label: 'Study', count: study.count ?? undefined }]} />
      {tab !== 'study' ? (
        <div className="flex items-center gap-2">
          {!archived && tab === 'notes' && listedNotes.length ? (
            <SelectToggleButton
              active={noteSelection.active}
              onToggle={() => (noteSelection.active ? noteSelection.clear() : noteSelection.enter())}
            />
          ) : null}
          {!archived && tab === 'sources' && links.length ? (
            <SelectToggleButton
              active={sourceSelection.active}
              onToggle={() => (sourceSelection.active ? sourceSelection.clear() : sourceSelection.enter())}
            />
          ) : null}
          <ViewModeToggle value={viewMode} onChange={setViewMode} label="Space items layout" />
        </div>
      ) : null}
    </div>

    {tab === 'notes' ? <section className="mt-5" aria-label="Notes in this Space">
      {!archived ? (
        <BulkActionBar
          selection={noteSelection}
          totalCount={listedNotes.length}
          deleteLabel="Move to Trash"
          busy={notesBulkBusy}
          error={notesBulkError}
          onClearError={() => setNotesBulkError(null)}
          onRequestDelete={() => setConfirmNotesBulk(true)}
        />
      ) : null}
      {spaceNotes.isPending ? <ListSkeleton rows={3} label="Loading notes" />
        : spaceNotes.isError ? <ErrorState message={apiErrorMessage(spaceNotes.error)} onRetry={() => void spaceNotes.refetch()} />
        : listedNotes.length ? <>
        {viewMode === 'grid' ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {listedNotes.map((note) => {
              if (note.board) {
                const board = note.board
                return (
                  <li key={note.id} className="min-w-0">
                    <GlassFile
                      id={board.id}
                      name={note.title}
                      meta={`${KIND_LABEL[board.kind]} · ${shortDate(note.updatedAt)}`}
                      icon={KIND_ICON[board.kind]}
                      art={board.kind === 'notebook' ? 'lines' : 'dots'}
                      picture={board.thumbnailRevision != null ? boardThumbnailUrl(board.id, board.thumbnailRevision) : null}
                      onOpen={() => openBoard(board.id)}
                      selected={!archived && noteSelection.isSelected(note.id)}
                      selectionActive={!archived && noteSelection.active}
                      onToggleSelect={archived ? undefined : (shiftKey) => noteSelection.toggle(note.id, shiftKey)}
                      actions={archived ? null : <ActionMenu label={`Actions for ${note.title}`} items={[
                        { label: 'Remove from Space', icon: 'unlink', onSelect: () => void updateBoard(board.id, { spaceId: null }).catch(() => {}) },
                        { label: 'Move to Trash', icon: 'trash', destructive: true, onSelect: () => void trashBoard(board.id).catch(() => {}) },
                      ]} />}
                    />
                  </li>
                )
              }
              const home = note.id === space.homeNoteId
              const noteArchived = note.status === 'ARCHIVED'
              return (
                <li key={note.id} className="min-w-0">
                  <GlassFile
                    id={note.id}
                    name={note.title || 'Untitled note'}
                    meta={`Edited ${shortDate(note.updatedAt)}`}
                    icon={home ? 'pin' : 'document'}
                    onOpen={() => onOpenNote(note.id, space.id)}
                    intent={noteIntent(note.id)}
                    selected={!archived && noteSelection.isSelected(note.id)}
                    selectionActive={!archived && noteSelection.active}
                    onToggleSelect={archived ? undefined : (shiftKey) => noteSelection.toggle(note.id, shiftKey)}
                    actions={archived ? null : <ActionMenu label={`Actions for ${note.title || 'note'}`} items={[
                      home ? { label: 'Clear home note', icon: 'pin', onSelect: () => actions.clearHome.mutate(space.id) }
                        : { label: 'Set as home note', icon: 'pin', onSelect: () => actions.setHome.mutate({ spaceId: space.id, noteId: note.id }), disabled: noteArchived, hint: noteArchived ? 'Archived' : undefined },
                      { label: 'Remove from Space', icon: 'unlink', onSelect: () => actions.removeNote.mutate({ spaceId: space.id, noteId: note.id }) },
                    ]} />}
                  />
                </li>
              )
            })}
          </ul>
        ) : <>
        {/* Drive-style table: click a column to sort by it, click again to flip the arrow. */}
        <div role="row" className="grid min-h-12 grid-cols-[1.5rem_minmax(0,1fr)_2.75rem] items-center gap-3 border-b border-default text-sm text-muted sm:grid-cols-[1.5rem_minmax(0,1fr)_7rem_9rem_2.75rem] lg:grid-cols-[1.5rem_minmax(0,1fr)_8rem_9rem_9rem_2.75rem]">
          {archived ? <span aria-hidden="true" /> : (
            <SelectionCheckbox
              checked={noteSelection.allSelected}
              indeterminate={noteSelection.someSelected}
              onToggle={() => noteSelection.toggleAll()}
              label={noteSelection.allSelected ? 'Deselect all notes in Space' : 'Select all notes in Space'}
              alwaysVisible
            />
          )}
          {SPACE_NOTE_SORTS.filter((column) => column.id === 'name').map((column) => <SortHeader key={column.id} label={column.label} active={sort.by === column.id} dir={sort.dir} onClick={() => setSort(nextSort(sort, column.id))} />)}
          <span role="columnheader" className="hidden sm:block">Owner</span>
          <span className="hidden sm:block"><SortHeader label="Last edited" active={sort.by === 'updated'} dir={sort.dir} onClick={() => setSort(nextSort(sort, 'updated'))} /></span>
          <span className="hidden lg:block"><SortHeader label="Date created" active={sort.by === 'created'} dir={sort.dir} onClick={() => setSort(nextSort(sort, 'created'))} /></span>
          <span aria-hidden="true" />
        </div>
        <ul className="divide-y divide-default border-b border-default">
        {listedNotes.map((note) => {
          const isChecked = !archived && noteSelection.isSelected(note.id)
          if (note.board) {
            const board = note.board
            return <li key={note.id} className={`group grid grid-cols-[1.5rem_minmax(0,1fr)_2.75rem] items-center gap-3 transition-colors sm:grid-cols-[1.5rem_minmax(0,1fr)_7rem_9rem_2.75rem] lg:grid-cols-[1.5rem_minmax(0,1fr)_8rem_9rem_9rem_2.75rem] ${isChecked ? 'bg-button/[0.08]' : 'hover:bg-foreground/[0.03]'}`}>
              {archived ? <span aria-hidden="true" /> : (
                <SelectionCheckbox
                  checked={isChecked}
                  alwaysVisible={noteSelection.active}
                  onToggle={(shiftKey) => noteSelection.toggle(note.id, shiftKey)}
                  label={`${isChecked ? 'Deselect' : 'Select'} ${note.title}`}
                />
              )}
              <button
                type="button"
                onClick={(event) => {
                  if (!archived && noteSelection.active) {
                    noteSelection.toggle(note.id, event.shiftKey)
                    return
                  }
                  openBoard(board.id)
                }}
                className="flex min-h-14 min-w-0 items-center gap-3 py-2 text-left"
              >
                {board.thumbnailRevision != null
                  ? <BoardPicture src={boardThumbnailUrl(board.id, board.thumbnailRevision)} className="block h-8 w-[3.2rem] shrink-0 rounded-md bg-raised object-cover ring-1 ring-foreground/10"
                    fallback={<span className="gf-tile-icon"><AppIcon name={KIND_ICON[board.kind]} className="size-3.5" /></span>} />
                  : <span className="gf-tile-icon"><AppIcon name={KIND_ICON[board.kind]} className="size-3.5" /></span>}
                <span className="flex min-w-0 items-center gap-2"><span className="truncate text-sm font-medium text-foreground">{note.title}</span><span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-xs text-muted">{KIND_LABEL[board.kind]}</span></span>
              </button>
              <span className="hidden min-w-0 items-center gap-2 text-sm text-muted sm:flex"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-inverse">{ownerInitial}</span>me</span>
              <span className="hidden truncate text-sm text-muted sm:block">{shortDate(note.updatedAt)}</span>
              <span className="hidden truncate text-sm text-muted lg:block">{shortDate(note.createdAt)}</span>
              {archived ? <span aria-hidden="true" /> : <ActionMenu label={`Actions for ${note.title}`} items={[
                { label: 'Remove from Space', icon: 'unlink', onSelect: () => void updateBoard(board.id, { spaceId: null }).catch(() => {}) },
                { label: 'Move to Trash', icon: 'trash', destructive: true, onSelect: () => void trashBoard(board.id).catch(() => {}) },
              ]} />}
            </li>
          }
          const home = note.id === space.homeNoteId
          const noteArchived = note.status === 'ARCHIVED'
          return <li key={note.id} className={`group grid grid-cols-[1.5rem_minmax(0,1fr)_2.75rem] items-center gap-3 transition-colors sm:grid-cols-[1.5rem_minmax(0,1fr)_7rem_9rem_2.75rem] lg:grid-cols-[1.5rem_minmax(0,1fr)_8rem_9rem_9rem_2.75rem] ${isChecked ? 'bg-button/[0.08]' : 'hover:bg-foreground/[0.03]'}`}>
            {archived ? <span aria-hidden="true" /> : (
              <SelectionCheckbox
                checked={isChecked}
                alwaysVisible={noteSelection.active}
                onToggle={(shiftKey) => noteSelection.toggle(note.id, shiftKey)}
                label={`${isChecked ? 'Deselect' : 'Select'} ${note.title || 'Untitled note'}`}
              />
            )}
            <button
              type="button"
              onClick={(event) => {
                if (!archived && noteSelection.active) {
                  noteSelection.toggle(note.id, event.shiftKey)
                  return
                }
                onOpenNote(note.id, space.id)
              }}
              {...(!archived && noteSelection.active ? {} : noteIntent(note.id))}
              className="flex min-h-14 min-w-0 items-center gap-3 py-2 text-left"
            >
              <span className="gf-tile-icon"><AppIcon name={home ? 'pin' : 'document'} className="size-3.5" /></span>
              <span className="flex min-w-0 items-center gap-2"><span className="truncate text-sm font-medium text-foreground">{note.title || 'Untitled note'}</span>{home ? <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-xs text-muted">Home</span> : null}{noteArchived ? <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-xs text-subtle">Archived</span> : null}</span>
            </button>
            <span className="hidden min-w-0 items-center gap-2 text-sm text-muted sm:flex"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-inverse">{ownerInitial}</span>me</span>
            <span className="hidden truncate text-sm text-muted sm:block">{shortDate(note.updatedAt)}</span>
            <span className="hidden truncate text-sm text-muted lg:block">{shortDate(note.createdAt)}</span>
            {archived ? <span aria-hidden="true" /> : <ActionMenu label={`Actions for ${note.title || 'note'}`} items={[
              home ? { label: 'Clear home note', icon: 'pin', onSelect: () => actions.clearHome.mutate(space.id) }
                : { label: 'Set as home note', icon: 'pin', onSelect: () => actions.setHome.mutate({ spaceId: space.id, noteId: note.id }), disabled: noteArchived, hint: noteArchived ? 'Archived' : undefined },
              { label: 'Remove from Space', icon: 'unlink', onSelect: () => actions.removeNote.mutate({ spaceId: space.id, noteId: note.id }) },
            ]} />}
          </li>
        })}
      </ul>
        </>}
        {spaceNotes.hasNextPage ? <div className="mt-4 flex justify-center"><button type="button" onClick={() => void spaceNotes.fetchNextPage()} disabled={spaceNotes.isFetchingNextPage} className={buttonSecondary}>{spaceNotes.isFetchingNextPage ? 'Loading…' : 'Load more notes'}</button></div> : null}
      </> : <EmptyState icon="document" title="No notes in this Space" body={archived ? 'This archived Space has no notes.' : 'Use New note at the top to write one here, or its arrow to move an existing note in.'} />}
    </section> : tab === 'study' ? <StudySection study={study} archived={archived} />
    : <section className="mt-5" aria-label="Sources linked to this Space">
      {!archived ? (
        <BulkActionBar
          selection={sourceSelection}
          totalCount={sortedLinks.length}
          deleteLabel="Remove from Space"
          busy={sourcesBulkBusy}
          error={sourcesBulkError}
          onClearError={() => setSourcesBulkError(null)}
          onRequestDelete={() => setConfirmSourcesBulk(true)}
        />
      ) : null}
      {!archived && atLinkLimit ? <p role="status" className="mb-3 text-sm text-muted">This Space has the maximum of {linkLimit} linked sources.</p> : null}
      {spaceSources.isPending ? <ListSkeleton rows={3} label="Loading sources" />
        : spaceSources.isError ? <ErrorState message={apiErrorMessage(spaceSources.error)} onRetry={() => void spaceSources.refetch()} />
        : links.length ? (
          viewMode === 'grid' ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {sortedLinks.map((link) => {
                const matched = sources.find((s) => s.id === link.sourceId)
                const record: SourceRecord = matched ?? {
                  id: link.sourceId,
                  kind: link.source.kind as SourceRecord['kind'],
                  title: link.source.title,
                  status: link.source.status as SourceRecord['status'],
                  sensitivity: link.source.sensitivity as SourceRecord['sensitivity'],
                  updatedAt: Date.parse(link.createdAt) || 0,
                  stage: null,
                  failureCode: null,
                  partialReason: null,
                  assetId: null,
                }
                return (
                  <li key={link.sourceId} className="min-w-0">
                    <SourceGlassFile
                      source={record}
                      metaText={`${sourceKindMeta(record.kind).label} · ${shortDate(link.createdAt)}`}
                      onOpen={() => openSource(link.sourceId)}
                      selected={!archived && sourceSelection.isSelected(link.sourceId)}
                      selectionActive={!archived && sourceSelection.active}
                      onToggleSelect={archived ? undefined : (shiftKey) => sourceSelection.toggle(link.sourceId, shiftKey)}
                      actions={archived ? null : <ActionMenu label={`Actions for ${record.title}`} items={[
                        { label: 'Remove from Space', icon: 'unlink', onSelect: () => actions.unlink.mutate({ spaceId: space.id, sourceId: link.sourceId }) },
                      ]} />}
                    />
                  </li>
                )
              })}
            </ul>
          ) : <>
        {/* Same table as Notes: one header row, the same row height and columns that sort. */}
        <div role="row" className={`${SOURCE_COLUMNS} min-h-12 border-b border-default text-sm text-muted`}>
          {archived ? <span aria-hidden="true" /> : (
            <SelectionCheckbox
              checked={sourceSelection.allSelected}
              indeterminate={sourceSelection.someSelected}
              onToggle={() => sourceSelection.toggleAll()}
              label={sourceSelection.allSelected ? 'Deselect all sources in Space' : 'Select all sources in Space'}
              alwaysVisible
            />
          )}
          <SortHeader label="Name" active={sourceSort.by === 'name'} dir={sourceSort.dir} onClick={() => setSourceSort(nextSourceSort(sourceSort, 'name'))} />
          <span role="columnheader" className="hidden sm:block">Type</span>
          <span role="columnheader" className="hidden lg:block">Use by default</span>
          <span role="columnheader" className="hidden md:block">Priority</span>
          <span className="hidden sm:block"><SortHeader label="Date linked" active={sourceSort.by === 'created'} dir={sourceSort.dir} onClick={() => setSourceSort(nextSourceSort(sourceSort, 'created'))} /></span>
          <span aria-hidden="true" />
        </div>
        <ul className="divide-y divide-default border-b border-default">
        {sortedLinks.map((link) => <LinkedSourceRow key={link.sourceId} link={link} archived={archived}
          onOpen={() => openSource(link.sourceId)}
          selected={!archived && sourceSelection.isSelected(link.sourceId)}
          selectionActive={!archived && sourceSelection.active}
          onToggleSelect={archived ? undefined : (shiftKey) => sourceSelection.toggle(link.sourceId, shiftKey)}
          onToggle={(enabledByDefault) => actions.updateLink.mutate({ spaceId: space.id, sourceId: link.sourceId, body: { enabledByDefault } })}
          onPriority={(priority) => actions.updateLink.mutate({ spaceId: space.id, sourceId: link.sourceId, body: { priority } })}
          onUnlink={() => actions.unlink.mutate({ spaceId: space.id, sourceId: link.sourceId })} />)}
      </ul></>
        ) : <EmptyState icon="library" title="No sources linked" body="Link Library sources so this Space’s notes and questions can draw on them. Linking never copies the file." />}
    </section>}

    <SpaceFormDialog open={editing} onClose={() => setEditing(false)} initial={space} onSubmit={save} />
    <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} destructive confirmLabel="Delete Space" title={`Delete “${space.name}”?`}
      body="Notes become standalone; nothing else is deleted. Its Library sources stay in your Library."
      onConfirm={() => actions.remove.mutate(space.id, { onSuccess: () => navigate('spaces') })} />
    <ConfirmDialog
      open={confirmNotesBulk}
      onClose={() => { if (!notesBulkBusy) setConfirmNotesBulk(false) }}
      destructive
      confirmLabel={notesBulkBusy ? 'Moving…' : 'Move to Trash'}
      title={`Move ${selectedSpaceNotes.length} ${selectedSpaceNotes.length === 1 ? 'item' : 'items'} to Trash?`}
      body="Deleted notes and boards stay in Trash for 30 days, and you can restore them any time from Settings → Trash."
      onConfirm={() => { void onConfirmNotesBulk() }}
    />
    <ConfirmDialog
      open={confirmSourcesBulk}
      onClose={() => { if (!sourcesBulkBusy) setConfirmSourcesBulk(false) }}
      destructive
      confirmLabel={sourcesBulkBusy ? 'Removing…' : 'Remove from Space'}
      title={`Remove ${selectedSpaceLinks.length} ${selectedSpaceLinks.length === 1 ? 'source' : 'sources'} from ${space.name}?`}
      body="These sources will be unlinked from this Space, but they will stay in your Library."
      onConfirm={() => { void onConfirmSourcesBulk() }}
    />
    <PickerDialog open={picking === 'note'} onClose={() => setPicking(null)} title="Add a note to this Space" description="A note belongs to one Space. A note from another Space moves here." items={otherNotes} empty="All your notes are already in this Space."
      render={(note) => <><AppIcon name="document" className="size-4 shrink-0 text-muted" /><span className="min-w-0 flex-1 truncate text-sm text-foreground">{note.title || 'Untitled note'}</span></>}
      onPick={(note) => actions.addNote.mutate({ spaceId: space.id, noteId: note.id })} />
    <PickerDialog open={picking === 'source'} onClose={() => setPicking(null)} title="Link a Library source" description="The source stays in your Library and can be linked to other Spaces too." items={unlinkedSources} empty="Every Library source is already linked here."
      render={(source) => <><AppIcon name={sourceKindMeta(source.kind).icon} className="size-4 shrink-0 text-muted" /><span className="min-w-0 flex-1 truncate text-sm text-foreground">{source.title}</span><StatusChip status={source.status} stage={source.stage} /></>}
      onPick={(source) => actions.link.mutate({ spaceId: space.id, sourceId: source.id })} />
    <SpaceShareDialog
      open={sharing}
      spaceId={space.id}
      spaceName={space.name}
      onClose={() => setSharing(false)}
    />
  </PageFrame>
  </div>
}

function LinkedSourceRow({
  link,
  archived,
  onOpen,
  selected = false,
  selectionActive = false,
  onToggleSelect,
  onToggle,
  onPriority,
  onUnlink,
}: {
  link: SpaceSourceLinkDto
  archived: boolean
  onOpen: () => void
  selected?: boolean
  selectionActive?: boolean
  onToggleSelect?: (shiftKey: boolean) => void
  onToggle: (value: boolean) => void
  onPriority: (value: number) => void
  onUnlink: () => void
}) {
  const meta = sourceKindMeta(link.source.kind as SourceRecord['kind'])
  const preset = priorityPresets.find((item) => item.value === link.priority)
  return <li className={`group ${SOURCE_COLUMNS} min-h-14 transition-colors ${selected ? 'bg-button/[0.08]' : 'hover:bg-foreground/[0.03]'}`}>
    {archived || !onToggleSelect ? <span aria-hidden="true" /> : (
      <SelectionCheckbox
        checked={selected}
        alwaysVisible={selectionActive}
        onToggle={onToggleSelect}
        label={`${selected ? 'Deselect' : 'Select'} ${link.source.title}`}
      />
    )}
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-11 min-w-0 items-center gap-3 text-left transition-colors hover:text-button focus-visible:outline-none focus-visible:underline"
    >
      <span className="gf-tile-icon"><AppIcon name={meta.icon} className="size-3.5" /></span>
      <span className="truncate text-sm font-medium text-foreground group-hover:text-foreground">{link.source.title}</span>
      <StatusChip status={link.source.status as SourceStatus} />
    </button>
    <span className="hidden truncate text-sm text-muted sm:block">{meta.label}</span>
    <label className="hidden min-h-11 items-center gap-2 text-sm text-muted lg:flex">
      <input type="checkbox" disabled={archived} checked={link.enabledByDefault} onChange={(event) => onToggle(event.target.checked)} className="size-5 accent-[var(--ui-button)]" aria-label={`Use ${link.source.title} by default`} />{link.enabledByDefault ? 'On' : 'Off'}
    </label>
    <span className="hidden md:block">
      <Select disabled={archived} value={preset ? String(preset.value) : 'custom'} onChange={(event) => onPriority(Number(event.target.value))} aria-label={`Priority of ${link.source.title}`} className="min-h-9 w-full rounded-lg px-2 text-sm text-foreground hover:bg-foreground/[0.05]" title={`Exact value ${link.priority} (−100 to 100)`}>
        {preset ? null : <option value="custom" disabled>{priorityLabel(link.priority)} ({link.priority})</option>}
        {priorityPresets.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </Select>
    </span>
    <span className="hidden truncate text-sm text-muted sm:block">{shortDate(link.createdAt)}</span>
    {archived ? <span aria-hidden="true" /> : <ActionMenu label={`Actions for ${link.source.title}`} items={[
      { label: link.enabledByDefault ? 'Stop using by default' : 'Use by default', icon: 'check', onSelect: () => onToggle(!link.enabledByDefault) },
      { label: 'Unlink from Space', icon: 'unlink', onSelect: onUnlink },
    ]} />}
  </li>
}

const STUDY_TONE: Record<StudyStatus['tone'], { className: string; icon: IconName }> = {
  ready: { className: 'bg-feature-research text-accent', icon: 'checkCircle' },
  working: { className: 'bg-surface text-muted', icon: 'clock' },
  attention: { className: 'bg-button/15 text-button', icon: 'comment' },
  danger: { className: 'bg-danger-surface text-danger', icon: 'alert' },
  muted: { className: 'bg-surface text-subtle', icon: 'archive' },
}

/** The Space's roadmaps, decks, quizzes, guides and lesson plans, in the same table as Notes and Sources. */
function StudySection({ study, archived }: { study: SpaceStudyValue; archived: boolean }) {
  const { items, status, sort, sortBy, open, moveTargets, moveTo, archive, busyId } = study
  const { retryingId, retryFailedDeck } = useRetryFailedDeck()
  // Which item the Move to Space picker is open for; local, like the other pickers on this page.
  const [moving, setMoving] = useState<Artifact | null>(null)
  return <section className="mt-5" aria-label="Study materials in this Space">
    {status.loading ? <ListSkeleton rows={3} label="Loading study materials" />
      : status.error ? <ErrorState message={apiErrorMessage(status.error)} onRetry={status.retry} />
      : items.length ? <>
      <div role="row" className={`${STUDY_COLUMNS} min-h-12 border-b border-default text-sm text-muted`}>
        <SortHeader label="Name" active={sort.by === 'name'} dir={sort.dir} onClick={() => sortBy('name')} />
        <span role="columnheader" className="hidden sm:block">Type</span>
        <span className="hidden sm:block"><SortHeader label="Last updated" active={sort.by === 'updated'} dir={sort.dir} onClick={() => sortBy('updated')} /></span>
        <span role="columnheader" className="hidden lg:block">Status</span>
        <span aria-hidden="true" />
      </div>
      <ul className="divide-y divide-default border-b border-default">
        {items.map((item) => {
          const meta = studyTypeMeta(item.type)
          const state = studyStatus(item)
          const iconStatus: StatusIconState =
            state.tone === 'attention'
              ? 'ATTENTION'
              : state.tone === 'working'
                ? 'GENERATING'
                : state.tone === 'ready'
                  ? 'READY'
                  : state.tone === 'danger'
                    ? 'FAILED'
                    : 'ARCHIVED'
          const chip = <StatusIcon status={iconStatus} label={state.label} />
          const canRetryDeck = !archived && item.type === 'FLASHCARD_DECK' && iconStatus === 'FAILED'
          const retryingThis = retryingId === item.id
          return <li key={item.id} className={`${STUDY_COLUMNS} transition-colors hover:bg-foreground/[0.03]`}>
            <button type="button" onClick={() => open(item)} className="flex min-h-14 min-w-0 items-center gap-3 py-2 text-left">
              <span className="gf-tile-icon"><AppIcon name={meta.icon} className="size-3.5" /></span>
              <span className="truncate text-sm font-medium text-foreground">{item.title || 'Untitled'}</span>
              <span className="lg:hidden">{chip}</span>
            </button>
            <span className="hidden truncate text-sm text-muted sm:block">{meta.label}</span>
            <span className="hidden truncate text-sm text-muted sm:block">{shortDate(item.updatedAt)}</span>
            <span className="hidden items-center gap-2 lg:flex">
              {chip}
              {canRetryDeck ? (
                <button
                  type="button"
                  onClick={() => void retryFailedDeck(item)}
                  disabled={retryingId !== null || busyId === item.id}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-default bg-canvas px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface disabled:opacity-50"
                >
                  {retryingThis
                    ? <span className="size-3 animate-spin rounded-full border-2 border-default border-t-foreground motion-reduce:animate-none" aria-hidden="true" />
                    : <AppIcon name="restore" className="size-3" />}
                  {retryingThis ? 'Retrying…' : 'Retry'}
                </button>
              ) : null}
            </span>
            <ActionMenu label={`Actions for ${item.title || 'study item'}`} items={[
              ...(canRetryDeck ? [{ label: retryingThis ? 'Retrying…' : 'Retry', icon: 'restore' as const, onSelect: () => void retryFailedDeck(item), disabled: retryingId !== null || busyId === item.id }] : []),
              { label: 'Open', icon: 'chevron', onSelect: () => open(item) },
              ...(archived ? [] : [
                { label: 'Move to Space', icon: 'space' as const, onSelect: () => setMoving(item), disabled: busyId === item.id || moveTargets.length === 0, hint: moveTargets.length === 0 ? 'No other Spaces' : undefined },
                { label: 'Archive', icon: 'archive' as const, onSelect: () => archive(item.id), disabled: busyId === item.id },
              ]),
            ]} />
          </li>
        })}
      </ul>
      {status.hasMore ? <div className="mt-4 flex justify-center"><button type="button" onClick={status.loadMore} disabled={status.loadingMore} className={buttonSecondary}>{status.loadingMore ? 'Loading…' : 'Load more'}</button></div> : null}
    </> : <EmptyState icon="sparkles" title="Nothing to study yet" body={archived ? 'This archived Space has no study materials.' : 'Use Make flashcards in the New note menu, or ask the assistant in a note for a roadmap. They show up here.'} />}
    <PickerDialog open={moving !== null} onClose={() => setMoving(null)} title={`Move “${moving?.title || 'study item'}”`} description="It leaves this Space and shows up in the one you pick." items={moveTargets} empty="You have no other active Spaces."
      render={(space) => <><SpaceGlyph icon={space.icon} size="sm" /><span className="min-w-0 flex-1 truncate text-sm text-foreground">{space.name}</span></>}
      onPick={(space) => { if (moving) moveTo(moving.id, space.id) }} />
  </section>
}
