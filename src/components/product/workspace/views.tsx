'use client'

import { useReducer, type ReactNode } from 'react'
import { AppIcon, type IconName } from '../AppIcon'
import { useCurrentUser } from '../SessionGate'
import { firstName, greeting } from '../../../lib/identity'
import type { NoteRecord, SpaceRecord } from './model'
import { updatedLabel } from './SpaceViews'
import { confirmTargetReducer, DELETE_NOTE_COPY, deleteNoteTitle } from './trashModel'
import { apiErrorMessage } from '../../../lib/api/errors'
import { useNavigation } from '@/hooks/use-navigation'
import { useBoards } from '@/hooks/use-boards'
import { useNotes } from '@/hooks/use-notes'
import { useNoteIntent, type NoteIntentProps } from '@/hooks/use-note-prefetch'
import { useSharing } from '@/hooks/use-sharing'
import { useSpaces } from '@/hooks/use-spaces'
import { useHome } from '@/hooks/use-home'
import { KIND_ICON, KIND_LABEL, showSeeAll } from './homeModel'
import { GlassFile } from './GlassFile'
import { boardThumbnailUrl } from '../../../lib/api/boards'
import { NewSpaceFolder, NewSpaceKey, SpaceFolder } from './SpaceFolder'
import { ActionMenu, ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageFrame, PageHeading, SharedBadge, SpaceGlyph, Tabs, buttonPrimary, buttonSecondary } from './ui'

/** Loading state of the server notes list. */
export type ListStatus = { loading: boolean; error: unknown; retry: () => void; hasMore?: boolean; loadMore?: () => void; loadingMore?: boolean }

function Row({ icon, leading, title, meta, trailing, actions, onClick, intent }: { icon?: IconName; leading?: ReactNode; title: string; meta?: ReactNode; trailing?: ReactNode; actions?: ReactNode; onClick: () => void; intent?: NoteIntentProps }) {
  return <div className="flex items-center gap-2">
    <button type="button" onClick={onClick} {...intent} className="flex min-h-[4.25rem] min-w-0 flex-1 items-center gap-3 py-3 text-left">
      {leading ?? <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-muted"><AppIcon name={icon ?? 'document'} className="size-4" /></span>}
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-foreground">{title}</span>{meta ? <span className="mt-0.5 block truncate text-xs text-muted">{meta}</span> : null}</span>
      {trailing}
      {actions ? null : <AppIcon name="chevron" className="size-4 shrink-0 text-subtle" />}
    </button>
    {actions}
  </div>
}

function spaceName(spaces: SpaceRecord[], id: string | null) {
  return id ? spaces.find((space) => space.id === id)?.name : undefined
}

function NoteRowMenu({ note, onShare, onRequestDelete }: { note: NoteRecord; onShare: () => void; onRequestDelete: () => void }) {
  return <ActionMenu label={`Actions for ${note.title || 'note'}`} items={[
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
  const noteById = (id: string) => notes.find((note) => note.id === id)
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
      <div className="flex items-center justify-between gap-4"><h2 id="continue-heading" className="font-display text-[1.6rem] font-normal tracking-[-0.03em] text-foreground">Continue</h2>{showSeeAll(home.notesTotal) ? <button type="button" onClick={() => navigate('notes')} className="min-h-11 rounded-lg px-3 text-sm font-medium text-button hover:bg-surface">See all</button> : null}</div>
      <div className="mt-2"><Tabs tabs={home.tabs} value={home.filter} onChange={home.setFilter} label="Filter recent work" /></div>
      {notesStatus.loading ? <div className="mt-4"><ListSkeleton rows={3} label="Loading recent work" /></div>
        : notesStatus.error ? <div className="mt-4"><ErrorState message={apiErrorMessage(notesStatus.error)} onRetry={notesStatus.retry} /></div>
        : home.items.length ? <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {home.items.map((item) => {
            if (item.kind !== 'note') return <li key={item.id} className="min-w-0">
              <GlassFile id={item.id} name={item.title} meta={[KIND_LABEL[item.kind], spaceName(spaces, item.spaceId), `Edited ${updatedLabel(item.updatedAt)}`].filter(Boolean).join(' · ')} icon={KIND_ICON[item.kind]}
                art={item.kind === 'notebook' ? 'lines' : 'dots'} picture={item.thumbnailRevision != null ? boardThumbnailUrl(item.id, item.thumbnailRevision) : null} onOpen={() => openBoard(item.id)}
                actions={<ActionMenu label={`Actions for ${item.title}`} items={[{ label: 'Move to Trash', icon: 'trash', destructive: true, onSelect: () => void trashBoard(item.id).catch(() => {}) }]} />} />
            </li>
            const note = noteById(item.id)
            return <li key={item.id} className="min-w-0">
              <GlassFile id={item.id} name={item.title} meta={[KIND_LABEL[item.kind], spaceName(spaces, item.spaceId), `Edited ${updatedLabel(item.updatedAt)}`].filter(Boolean).join(' · ')} icon={KIND_ICON[item.kind]}
                onOpen={() => navigate(`note:${item.id}`)} intent={noteIntent(item.id)} badge={item.shared ? <SharedBadge /> : null}
                actions={note ? <NoteRowMenu note={note} onShare={() => openShareDialog(note.id)} onRequestDelete={() => dispatchDelete({ type: 'OPEN', target: note })} /> : null} />
            </li>
          })}
        </ul>
        : home.filter === 'boards' ? <div className="mt-4"><EmptyState icon="board" title="No boards yet" body="Notebooks and whiteboards show here. Start one above to draw by hand and add live figures." /></div>
        : <div className="mt-4"><EmptyState icon="document" title="Nothing here yet" body="Your first note can be a question, a lecture outline or a thought worth keeping." action={<button type="button" onClick={() => createNote()} className={buttonPrimary}>Write a note</button>} /></div>}
    </section> : null}
    <section aria-labelledby="spaces-heading" className="mt-12 min-w-0">
      <div className="flex items-center justify-between gap-4"><h2 id="spaces-heading" className="font-display text-[1.6rem] font-normal tracking-[-0.03em] text-foreground">Spaces</h2><div className="flex items-center gap-2">{showSeeAll(home.spacesTotal) ? <button type="button" onClick={() => navigate('spaces')} className="min-h-11 rounded-lg px-3 text-sm font-medium text-button hover:bg-surface">See all</button> : null}<NewSpaceKey onClick={home.newSpace} /></div></div>
      <ul className="mt-2 grid grid-cols-1 items-end justify-items-center gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {home.topSpaces.map((space, index) => <li key={space.id} className="flex w-full min-w-0 justify-center"><SpaceFolder space={space} appearDelay={index * 140} /></li>)}
        <li className="flex w-full min-w-0 justify-center"><NewSpaceFolder onAdd={home.newSpace} appearDelay={home.topSpaces.length * 140} /></li>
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
  </PageFrame>
}

export function NotesView() {
  const { notes, status: notesStatus, createNote, deleteNote } = useNotes()
  const { spaces } = useSpaces()
  const { navigate } = useNavigation()
  const { openShareDialog } = useSharing()
  const noteIntent = useNoteIntent()
  const [deleteState, dispatchDelete] = useReducer(confirmTargetReducer<NoteRecord>, { phase: 'idle' })
  const onNewNote = () => createNote()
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
  const sorted = notes.slice().sort((a, b) => b.updatedAt - a.updatedAt)
  return <PageFrame>
    <PageHeading title="Notes" subtitle="All your notes, newest first. A note can live in one Space or stand on its own."
      actions={<button type="button" onClick={onNewNote} className={buttonPrimary}><AppIcon name="plus" className="size-4" />New note</button>} />
    <div className="mt-8">
      {notesStatus.loading ? <ListSkeleton rows={6} label="Loading notes" />
        : notesStatus.error ? <ErrorState message={apiErrorMessage(notesStatus.error)} onRetry={notesStatus.retry} />
        : sorted.length ? <><div className="divide-y divide-default border-y border-default">
        {sorted.map((note) => {
          const space = spaces.find((item) => item.id === note.spaceId)
          return <Row key={note.id} title={note.title || 'Untitled note'} meta={`Updated ${updatedLabel(note.updatedAt)}`} onClick={() => navigate(`note:${note.id}`)} intent={noteIntent(note.id)}
            trailing={note.shared || space ? <span className="flex shrink-0 items-center gap-1.5">{note.shared ? <SharedBadge /> : null}{space ? <span className="hidden max-w-[10rem] items-center gap-1.5 truncate rounded-full bg-surface px-2 py-0.5 text-xs text-muted sm:inline-flex"><SpaceGlyph icon={space.icon} size="sm" /><span className="truncate">{space.name}</span></span> : null}</span> : null}
            actions={<NoteRowMenu note={note} onShare={() => openShareDialog(note.id)} onRequestDelete={() => dispatchDelete({ type: 'OPEN', target: note })} />} />
        })}
      </div>
        {notesStatus.hasMore ? <div className="mt-4 flex justify-center"><button type="button" onClick={notesStatus.loadMore} disabled={notesStatus.loadingMore} className={buttonSecondary}>{notesStatus.loadingMore ? 'Loading…' : 'Load more notes'}</button></div> : null}
      </> : <EmptyState icon="document" title="No notes yet" body="Write your first note, then organize it into a Space whenever you like." action={<button type="button" onClick={onNewNote} className={buttonPrimary}>New note</button>} />}
    </div>
    <ConfirmDialog
      open={deleteState.phase !== 'idle'}
      onClose={() => dispatchDelete({ type: 'CANCEL' })}
      destructive
      confirmLabel={DELETE_NOTE_COPY.confirmLabel}
      title={deleteNoteTitle(deleteState.phase === 'idle' ? '' : deleteState.target.title)}
      body={DELETE_NOTE_COPY.body}
      onConfirm={() => { void onConfirmDelete() }}
    />
  </PageFrame>
}
