'use client'

import { useEffect, useMemo, useState } from 'react'
import { AppIcon } from '../AppIcon'
import { SiteFavicon } from '../SiteFavicon'
import { apiErrorMessage, isApiError } from '../../../lib/api/errors'
import { assetsApi } from '../../../lib/api/assets'
import type { SourceVersionDto } from '../../../lib/api/library'
import type { Navigate, SourceKind, SourceRecord, SourceStatus, SpaceRecord } from './model'
import { sensitivities, sourceKindMeta, sourceKinds } from './model'
import { updatedLabel } from './SpaceViews'
import { BulkActionBar, SelectToggleButton, SelectionCheckbox, runBatched, useBulkSelection } from './bulkSelection'
import { processingSummary, stageLabel } from './sourceStatus'
import { useLibraryActions, useSource, useSourceProcessing, useSourceSpaces } from './useLibrary'
import { useCurrentUser } from '../SessionGate'
import { useLibrary } from '@/hooks/use-library'
import { useNavigation } from '@/hooks/use-navigation'
import { useSpaces } from '@/hooks/use-spaces'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'
import { SidePanel } from './sidePanel'
import { SourceGlassFile } from './SourceGlassFile'
import { WavyAudioPlayer } from './WavyAudioPlayer'
import { IndexStatusView } from './ContextSearch'
import { useSourceIndexStatus } from '@/hooks/use-context-search'
import { ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageFrame, PageHeading, SpaceGlyph, StatusChip, ViewModeToggle, buttonPrimary, buttonQuiet, buttonSecondary, inputClass, labelClass } from './ui'
import { Select } from '@/components/product/workspace/Select'

const statusFilters: { value: SourceStatus | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'READY', label: 'Ready' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'ARCHIVED', label: 'Archived' },
]

function matchesStatus(source: SourceRecord, filter: SourceStatus | 'ALL') {
  if (filter === 'ALL') return source.status !== 'ARCHIVED'
  if (filter === 'READY') return source.status === 'READY' || source.status === 'PARTIALLY_READY'
  if (filter === 'PROCESSING') return source.status === 'PENDING' || source.status === 'PROCESSING'
  if (filter === 'FAILED') return source.status === 'FAILED' || source.status === 'QUARANTINED'
  return source.status === filter
}

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={selected} onClick={onClick} className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors ${selected ? 'border-button bg-button text-inverse' : 'border-default text-muted hover:border-strong hover:text-foreground'}`}>{children}</button>
}

export function LibraryView() {
  const userId = useCurrentUser().id
  const { sources, status: listStatus } = useLibrary()
  const { spaces } = useSpaces()
  const { navigate, openSourceId, openSource: onOpenSource } = useNavigation()
  const { openDialog } = useWorkspaceUI()
  const onAdd = () => openDialog('source')
  const actions = useLibraryActions(userId)
  const [kind, setKind] = useState<SourceKind | 'ALL'>('ALL')
  const [status, setStatus] = useState<SourceStatus | 'ALL'>('ALL')
  const [query, setQuery] = useState('')
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list')
  const trimmedQuery = query.trim().toLowerCase()
  const visible = sources.filter((source) => {
    if (kind !== 'ALL' && source.kind !== kind) return false
    if (!matchesStatus(source, status)) return false
    if (!trimmedQuery) return true
    const title = source.title.toLowerCase()
    const typeLabel = sourceKindMeta(source.kind).label.toLowerCase()
    return title.includes(trimmedQuery) || typeLabel.includes(trimmedQuery)
  })

  const visibleIds = useMemo(() => visible.map((source) => source.id), [visible])
  const selection = useBulkSelection(visibleIds)
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkError, setBulkError] = useState<string | null>(null)

  const selectedSources = useMemo(() => {
    const picked = new Set(selection.selectedVisibleIds)
    return visible.filter((source) => picked.has(source.id))
  }, [visible, selection.selectedVisibleIds])

  const onConfirmBulkDelete = async () => {
    if (!selectedSources.length || bulkBusy) return
    setBulkBusy(true)
    setBulkError(null)
    try {
      const { failed } = await runBatched(selectedSources, (source) =>
        actions.remove.mutateAsync(source.id),
      )
      if (openSourceId && selectedSources.some((s) => s.id === openSourceId)) {
        onOpenSource(null)
      }
      selection.clear()
      if (failed.length) {
        setBulkError(
          `Could not delete ${failed.length} ${failed.length === 1 ? 'source' : 'sources'}: ${apiErrorMessage(failed[0]!.error)}`,
        )
      }
    } finally {
      setBulkBusy(false)
      setConfirmBulkDelete(false)
    }
  }

  return <PageFrame wide>
    <PageHeading
      title="Library"
      subtitle="Everything you study from: files, recordings, captions, web pages and text. Add a source once and use it in any Space or note."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {visible.length ? (
            <SelectToggleButton
              active={selection.active}
              onToggle={() => (selection.active ? selection.clear() : selection.enter())}
            />
          ) : null}
          <ViewModeToggle value={viewMode} onChange={setViewMode} label="Library layout" />
          <button type="button" onClick={onAdd} className={buttonPrimary}><AppIcon name="upload" className="size-4" />Add to Library</button>
        </div>
      }
    />

    <div className="mt-6 space-y-3">
      {sources.length ? (
        <div className="relative max-w-md">
          <AppIcon
            name="search"
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search Library…"
            aria-label="Search Library"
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
      <div role="group" aria-label="Filter by type" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <Chip selected={kind === 'ALL'} onClick={() => setKind('ALL')}>All types</Chip>
        {sourceKinds.map((item) => <Chip key={item.kind} selected={kind === item.kind} onClick={() => setKind(item.kind)}><AppIcon name={item.icon} className="size-4" />{item.label}</Chip>)}
      </div>
      <div role="group" aria-label="Filter by status" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {statusFilters.map((item) => <Chip key={item.value} selected={status === item.value} onClick={() => setStatus(item.value)}>{item.label}</Chip>)}
      </div>
    </div>

    <div className="mt-6">
      <BulkActionBar
        selection={selection}
        totalCount={visible.length}
        deleteLabel="Delete"
        busy={bulkBusy}
        error={bulkError}
        onClearError={() => setBulkError(null)}
        onRequestDelete={() => setConfirmBulkDelete(true)}
      />
      {listStatus.loading ? <ListSkeleton rows={5} label="Loading Library" />
        : listStatus.error ? <ErrorState message={apiErrorMessage(listStatus.error)} onRetry={listStatus.retry} />
        : visible.length ? (
          viewMode === 'grid' ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {visible.map((source) => {
                const meta = sourceKindMeta(source.kind)
                return (
                  <li key={source.id} className="min-w-0">
                    <SourceGlassFile
                      source={source}
                      metaText={`${meta.label} · ${updatedLabel(source.updatedAt)}`}
                      onOpen={() => onOpenSource(source.id)}
                      selected={selection.isSelected(source.id)}
                      selectionActive={selection.active}
                      onToggleSelect={(shiftKey) => selection.toggle(source.id, shiftKey)}
                    />
                  </li>
                )
              })}
            </ul>
          ) : (
          <div>
            <div className="hidden grid-cols-[1.5rem_minmax(0,2fr)_minmax(7rem,0.9fr)_minmax(7.5rem,0.8fr)_minmax(6.5rem,0.7fr)_1.25rem] items-center gap-4 px-3 pb-2.5 text-xs font-semibold uppercase tracking-[0.06em] text-subtle sm:grid">
              <SelectionCheckbox
                checked={selection.allSelected}
                indeterminate={selection.someSelected}
                onToggle={() => selection.toggleAll()}
                label={selection.allSelected ? 'Deselect all sources' : 'Select all sources'}
                alwaysVisible
              />
              <span>Name</span>
              <span>Type</span>
              <span>Created</span>
              <span>Status</span>
              <span className="sr-only">Open</span>
            </div>
            <ul className="divide-y divide-default/60">
              {visible.map((source) => {
                const meta = sourceKindMeta(source.kind)
                const dateText = updatedLabel(source.updatedAt)
                const isChecked = selection.isSelected(source.id)
                return (
                  <li
                    key={source.id}
                    className={`group grid grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-4 px-3 transition-colors ${
                      isChecked ? 'bg-button/[0.08]' : 'hover:bg-surface/60'
                    }`}
                  >
                    <SelectionCheckbox
                      checked={isChecked}
                      alwaysVisible={selection.active}
                      onToggle={(shiftKey) => selection.toggle(source.id, shiftKey)}
                      label={`${isChecked ? 'Deselect' : 'Select'} ${source.title}`}
                    />
                    <button
                      type="button"
                      onClick={(event) => {
                        if (selection.active) {
                          selection.toggle(source.id, event.shiftKey)
                          return
                        }
                        onOpenSource(source.id)
                      }}
                      className="grid min-h-[4.25rem] w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-4 py-3 text-left sm:grid-cols-[minmax(0,2fr)_minmax(7rem,0.9fr)_minmax(7.5rem,0.8fr)_minmax(6.5rem,0.7fr)_1.25rem]"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-muted">
                          {source.kind === 'WEB_PAGE' && source.host ? (
                            <SiteFavicon host={source.host} fallbackIcon={meta.icon} className="size-4" />
                          ) : (
                            <AppIcon name={meta.icon} className="size-4" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">{source.title}</span>
                          <span className="mt-0.5 block truncate text-xs text-muted sm:hidden">
                            {meta.label} · {dateText}
                          </span>
                        </span>
                      </span>
                      <span className="hidden truncate text-xs text-muted sm:block">{meta.label}</span>
                      <span className="hidden truncate text-xs text-muted sm:block">{dateText}</span>
                      <span className="justify-self-end sm:justify-self-start">
                        <StatusChip status={source.status} stage={source.stage} />
                      </span>
                      <AppIcon name="chevron" className="size-4 shrink-0 text-subtle" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
          )
        ) : sources.length
        ? <EmptyState icon="search" title="Nothing matches these filters" action={<button type="button" onClick={() => { setKind('ALL'); setStatus('ALL'); setQuery('') }} className={buttonSecondary}>Clear filters</button>} />
        : <EmptyState icon="library" title="Your Library is empty" body="Add PDFs, lecture recordings, YouTube captions, web pages or pasted text. They become searchable study material for your notes and Spaces." action={<button type="button" onClick={onAdd} className={buttonPrimary}><AppIcon name="upload" className="size-4" />Add to Library</button>} />}
    </div>

    <ConfirmDialog
      open={confirmBulkDelete}
      onClose={() => { if (!bulkBusy) setConfirmBulkDelete(false) }}
      destructive
      confirmLabel={bulkBusy ? 'Deleting…' : 'Delete'}
      title={`Delete ${selectedSources.length} ${selectedSources.length === 1 ? 'source' : 'sources'}?`}
      body="These sources will be removed from your Library and unlinked from any Spaces and notes that use them. This can’t be undone."
      onConfirm={() => { void onConfirmBulkDelete() }}
    />
  </PageFrame>
}

function provenanceFacts(version: SourceVersionDto | undefined) {
  const facts: string[] = []
  const provenance = version?.provenance
  if (!provenance) return facts
  if (provenance.pagesParsed != null) facts.push(provenance.pageCount != null && provenance.pageCount !== provenance.pagesParsed ? `${provenance.pagesParsed} of ${provenance.pageCount} pages read` : `${provenance.pagesParsed} pages`)
  if (provenance.durationMs != null) { const minutes = Math.round(provenance.durationMs / 60000); facts.push(minutes >= 1 ? `${minutes} min` : `${Math.round(provenance.durationMs / 1000)} s`) }
  if (provenance.coverage != null) facts.push(`${Math.round(provenance.coverage * 100)}% transcribed`)
  if (provenance.host) facts.push(provenance.host)
  return facts
}

export function SourceDrawer({ userId, sourceId, listed, spaces, navigate, onClose }: { userId: string; sourceId: string | null; listed?: SourceRecord; spaces: SpaceRecord[]; navigate: Navigate; onClose: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [fileError, setFileError] = useState('')
  /** Tracks whether the user explicitly switched away from the auto-opened PDF preview for a given key. */
  const [detailsOnlyKey, setDetailsOnlyKey] = useState<string | null>(null)
  const [pdfPreview, setPdfPreview] = useState<{ key: string; blobUrl: string | null; rawUrl: string | null; error: string }>({ key: '', blobUrl: null, rawUrl: null, error: '' })
  const [audioPreview, setAudioPreview] = useState<{ key: string; url: string | null; error: string }>({ key: '', url: null, error: '' })
  const detail = useSource(sourceId)
  const processing = useSourceProcessing(sourceId)
  const actions = useLibraryActions(userId)
  const usedIn = useSourceSpaces(sourceId, spaces.filter((space) => space.status === 'ACTIVE'))
  const source = detail.data
  const title = source?.title ?? listed?.title ?? 'Source'
  const status = processing.data?.sourceStatus ?? source?.status ?? listed?.status ?? 'PENDING'
  const latest = source?.versions[0]
  const stage = processing.data?.version?.processingStage ?? latest?.processingStage ?? listed?.stage ?? null
  const archived = status === 'ARCHIVED'
  const kind = source?.kind ?? listed?.kind ?? 'FILE'
  const meta = sourceKindMeta(kind)
  const fileAssetId = latest?.assetId ?? listed?.assetId ?? null
  const isAudioLike = kind === 'AUDIO_TRANSCRIPT' || (kind === 'FILE' && /\.(mp3|wav|m4a|ogg|webm|flac|aac)($|\?)/i.test(title))
  const isNonPdfFile = /\.(docx?|pptx?|xlsx?|csv|txt|md|json|png|jpe?g|gif|webp|svg)($|\?)/i.test(title)
  const hasPdfPages = (latest?.provenance?.pageCount ?? latest?.provenance?.pagesParsed ?? listed?.pageCount) != null
  const isPdfLike = kind === 'FILE' && !isAudioLike && !isNonPdfFile && (/\.pdf($|\?)/i.test(title) || hasPdfPages)
  const previewKey = sourceId && fileAssetId && isPdfLike ? `${sourceId}:${fileAssetId}` : ''
  const audioKey = sourceId && fileAssetId && isAudioLike ? `${sourceId}:${fileAssetId}` : ''
  const viewingPdf = Boolean(previewKey) && detailsOnlyKey !== previewKey
  const previewUrl = previewKey && pdfPreview.key === previewKey ? (pdfPreview.blobUrl ?? pdfPreview.rawUrl) : null
  const previewRawUrl = previewKey && pdfPreview.key === previewKey ? pdfPreview.rawUrl : null
  const previewError = previewKey && pdfPreview.key === previewKey ? pdfPreview.error : ''
  const loadingPreview = viewingPdf && pdfPreview.key !== previewKey
  const audioUrl = audioKey && audioPreview.key === audioKey ? audioPreview.url : null
  const audioError = audioKey && audioPreview.key === audioKey ? audioPreview.error : ''
  const loadingAudio = Boolean(audioKey) && audioPreview.key !== audioKey
  const searchable = status === 'READY' || status === 'PARTIALLY_READY'
  const index = useSourceIndexStatus(sourceId, searchable)

  // Fetch the PDF bytes into an inline `blob:` URL so browsers always preview it inside the iframe
  // instead of triggering a file download when the storage URL sends `Content-Disposition: attachment`.
  // Falls back to the signed URL directly if cross-origin fetch is blocked.
  useEffect(() => {
    if (!viewingPdf || !previewKey || !fileAssetId) return
    let cancelled = false
    let createdBlobUrl: string | null = null
    ;(async () => {
      try {
        const { url } = await assetsApi.download(fileAssetId)
        if (cancelled) return
        if (!/^(https?:\/\/|\/)/i.test(url)) {
          setPdfPreview({ key: previewKey, blobUrl: null, rawUrl: null, error: 'Unsupported preview URL.' })
          return
        }
        try {
          const response = await fetch(url)
          if (!response.ok) throw new Error(`Could not load PDF (${response.status}).`)
          const data = await response.arrayBuffer()
          if (cancelled) return
          createdBlobUrl = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }))
          setPdfPreview({ key: previewKey, blobUrl: createdBlobUrl, rawUrl: url, error: '' })
        } catch {
          if (cancelled) return
          setPdfPreview({ key: previewKey, blobUrl: null, rawUrl: url, error: '' })
        }
      } catch (cause) {
        if (cancelled) return
        setPdfPreview({ key: previewKey, blobUrl: null, rawUrl: null, error: apiErrorMessage(cause) })
      }
    })()
    return () => {
      cancelled = true
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl)
    }
  }, [viewingPdf, previewKey, fileAssetId])

  // Load the signed audio URL automatically so users can play recordings right inside the side panel
  useEffect(() => {
    if (!audioKey || !fileAssetId) return
    let cancelled = false
    assetsApi.download(fileAssetId).then(
      ({ url }) => {
        if (cancelled) return
        const safe = /^(https?:\/\/|\/)/i.test(url)
        setAudioPreview({ key: audioKey, url: safe ? url : null, error: safe ? '' : 'Unsupported audio URL.' })
      },
      (cause) => {
        if (cancelled) return
        setAudioPreview({ key: audioKey, url: null, error: apiErrorMessage(cause) })
      },
    )
    return () => { cancelled = true }
  }, [audioKey, fileAssetId])

  async function openFile() {
    if (!fileAssetId) return
    setFileError('')
    const tab = window.open('', '_blank')
    try {
      const { url } = previewRawUrl ? { url: previewRawUrl } : audioUrl ? { url: audioUrl } : await assetsApi.download(fileAssetId)
      if (tab) { tab.opener = null; tab.location.href = url } else if (!window.open(url, '_blank', 'noopener,noreferrer')) setFileError('Your browser blocked the new tab. Allow pop-ups to open the file.')
    } catch (cause) { tab?.close(); setFileError(apiErrorMessage(cause)) }
  }

  const retryError = actions.retry.error && isApiError(actions.retry.error, 'NOTHING_TO_RETRY') ? 'There’s nothing to retry: this source didn’t fail.' : null
  const cancelError = actions.cancel.error && isApiError(actions.cancel.error, 'NOT_CANCELLABLE') ? 'This source has already finished processing.' : null

  return <>
    <SidePanel
      open={Boolean(sourceId)}
      onClose={() => { setDetailsOnlyKey(null); onClose() }}
      title={title}
      description={meta.label}
      headerAction={sourceId && !viewingPdf && searchable ? <IndexStatusView status={index.data} subject="source" loading={index.isPending} align="right" /> : undefined}
      footer={sourceId && !viewingPdf ? <>
        <button type="button" onClick={() => setConfirmDelete(true)} disabled={actions.remove.isPending} className={`${buttonSecondary} mr-auto text-danger`}><AppIcon name="trash" className="size-4" />Delete</button>
        {archived
          ? <button type="button" disabled={actions.restore.isPending} onClick={() => actions.restore.mutate(sourceId)} className={buttonSecondary}><AppIcon name="restore" className="size-4" />Restore</button>
          : <button type="button" disabled={actions.archive.isPending} onClick={() => actions.archive.mutate(sourceId)} className={buttonSecondary}><AppIcon name="archive" className="size-4" />Archive</button>}
      </> : undefined}>
      {sourceId ? (
        viewingPdf ? (
          <div data-pdf-preview-drawer="true" className="flex h-[calc(100svh-9.5rem)] min-h-[28rem] flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => setDetailsOnlyKey(previewKey)} className={buttonSecondary}>
                <AppIcon name="settings" className="size-4" />
                Details
              </button>
              <button type="button" onClick={() => void openFile()} className={buttonQuiet}>
                <AppIcon name="file" className="size-4" />
                Open in new tab
              </button>
            </div>
            {fileError || previewError ? <p role="alert" className="text-sm text-danger">{fileError || previewError}</p> : null}
            <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-default bg-surface">
              {loadingPreview ? (
                <div role="status" className="grid h-full place-items-center text-sm text-muted">
                  Loading PDF…
                </div>
              ) : previewUrl ? (
                <iframe
                  src={previewUrl}
                  title={title}
                  className="block h-full w-full bg-raised"
                />
              ) : null}
            </div>
          </div>
        ) : (
        <div className="space-y-6">
        {detail.isError ? <ErrorState message={apiErrorMessage(detail.error)} onRetry={() => void detail.refetch()} /> : null}
        <section aria-label="Processing" className="space-y-3">
          {status !== 'READY' ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip status={status} stage={stage} />
                {source ? <span className="text-xs text-muted">Updated {updatedLabel(Date.parse(source.updatedAt) || 0)}</span> : null}
              </div>
              <p role="status" aria-live="polite" className="rounded-xl bg-surface p-3 text-sm leading-6 text-muted">{processingSummary(status, processing.data?.version ?? latest)}</p>
            </>
          ) : null}
          {processing.data?.canRetry || processing.data?.canCancel ? <div className="flex flex-wrap gap-2">
            {processing.data.canRetry ? <button type="button" disabled={actions.retry.isPending} onClick={() => actions.retry.mutate(sourceId)} className={buttonSecondary}><AppIcon name="restore" className="size-4" />{actions.retry.isPending ? 'Retrying…' : 'Retry processing'}</button> : null}
            {processing.data.canCancel ? <button type="button" disabled={actions.cancel.isPending} onClick={() => actions.cancel.mutate(sourceId)} className={buttonQuiet}><AppIcon name="close" className="size-4" />Cancel processing</button> : null}
          </div> : null}
          {retryError || cancelError ? <p role="alert" className="text-sm text-muted">{retryError ?? cancelError}</p> : null}
          {fileAssetId ? (
            <div className="space-y-3">
              {isAudioLike ? (
                loadingAudio ? (
                  <div className="inline-flex items-center rounded-full border border-default bg-surface px-4 py-2">
                    <p role="status" className="text-xs text-muted">Loading audio…</p>
                  </div>
                ) : audioUrl ? (
                  <WavyAudioPlayer src={audioUrl} title={title} />
                ) : audioError ? (
                  <p role="alert" className="text-xs text-danger">{audioError}</p>
                ) : null
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                {isPdfLike ? (
                  <button type="button" onClick={() => setDetailsOnlyKey(null)} className={buttonPrimary}>
                    <AppIcon name="file" className="size-4" />
                    Preview PDF
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void openFile()}
                  className={`${buttonSecondary} gloss-btn--soft`}
                >
                  <AppIcon name="file" className="size-4" />
                  {isPdfLike ? 'Open in new tab' : 'Open file'}
                </button>
                {fileError || previewError ? <p role="alert" className="w-full text-sm text-danger">{fileError || previewError}</p> : null}
              </div>
            </div>
          ) : null}
        </section>

        {source ? <>
          <label className={labelClass}>Title
            <input key={`${source.id}:${source.title}`} defaultValue={source.title} maxLength={300} disabled={archived}
              onBlur={(event) => { const next = event.target.value.trim(); if (next && next !== source.title) actions.update.mutate({ sourceId: source.id, body: { title: next } }); else event.target.value = source.title }}
              onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} className={inputClass} />
          </label>
          <label className={labelClass}>Sensitivity
            <Select value={source.sensitivity} disabled={archived || actions.update.isPending} onChange={(event) => actions.update.mutate({ sourceId: source.id, body: { sensitivity: event.target.value as SourceRecord['sensitivity'] } })} className={inputClass}>
              {sensitivities.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </Select>
            <span className="mt-1.5 block text-xs font-normal leading-5 text-muted">{sensitivities.find((item) => item.value === source.sensitivity)?.help} Restricted material is never sent to external AI.</span>
          </label>
        </> : <ListSkeleton rows={2} label="Loading source" />}

        <section aria-labelledby="source-spaces">
          <h3 id="source-spaces" className={labelClass}>Used in</h3>
          {usedIn.length ? <ul className="mt-2 space-y-1">{usedIn.map((space) => <li key={space.id}><button type="button" onClick={() => { onClose(); navigate(`space:${space.id}`) }} className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-1 text-left text-sm text-foreground hover:bg-surface"><SpaceGlyph icon={space.icon} size="sm" /><span className="truncate">{space.name}</span></button></li>)}</ul>
            : <p className="mt-1.5 text-sm text-muted">Not linked to any Space yet. Link it from a Space’s Sources tab.</p>}
        </section>

        {source?.versions.length ? <section aria-labelledby="source-versions">
          <h3 id="source-versions" className={labelClass}>Versions</h3>
          <ol className="mt-2 divide-y divide-default border-y border-default">
            {source.versions.map((version) => {
              const facts = provenanceFacts(version)
              return <li key={version.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-foreground">Version {version.versionNumber}</span><StatusChip status={version.status} stage={version.processingStage} /></div>
                {version.provenance?.documentTitle ? <p className="mt-1 break-words text-xs text-muted">Titled “{version.provenance.documentTitle}”</p> : null}
                {facts.length ? <p className="mt-1 text-xs text-muted">{facts.join(' · ')}</p> : null}
                {version.status === 'PROCESSING' && stageLabel(version.processingStage) ? <p className="mt-1 text-xs text-muted">{stageLabel(version.processingStage)}…</p> : null}
              </li>
            })}
          </ol>
        </section> : null}
        </div>
        )
      ) : null}
    </SidePanel>
    {sourceId ? <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} destructive confirmLabel="Delete source" title={`Delete “${title}”?`}
      body="It’s removed from every Space and note that uses it. The original file stays available in any note that shows it."
      onConfirm={() => actions.remove.mutate(sourceId, { onSuccess: onClose })} /> : null}
  </>
}
