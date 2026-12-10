'use client'

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createFeatureContext, useFeatureContext } from '@/components/product/features/createFeatureContext'
import { useCurrentUser } from '@/components/product/SessionGate'
import type { ListStatus } from '@/components/product/workspace/views'
import { useLibrary } from '@/hooks/use-library'
import { useNavigation } from '@/hooks/use-navigation'
import { useNotes } from '@/hooks/use-notes'
import { useOnlineStatus } from '@/hooks/use-sharing'
import { useSpaces } from '@/hooks/use-spaces'
import {
  ARTIFACT_GENERATION_POLL_MS,
  ARTIFACT_REGEN_MAX,
  DEFAULT_QUIZ_PREFERENCES,
  artifactListCursor,
  artifactOpenView,
  artifactScopeSelectionError,
  buildArtifactScope,
  buildQuizPreferences,
  generationFailureCode,
  generationOutcome,
  generationProgressLine,
  generationVersionId,
  isCurrentVersion,
  selectVersionId,
  type ArtifactScopeSelection,
  type QuizPreferencesForm,
} from '@/components/product/workspace/artifactModel'
import { isUsableSource, type SourceRecord } from '@/components/product/workspace/model'
import { ApiError, isApiError } from '@/lib/api/errors'
import {
  artifactsApi,
  streamArtifactGeneration,
  type Artifact,
  type ArtifactGeneration,
  type ArtifactType,
  type ArtifactVersion,
  type GenerationScope,
  type QuizPreferencesInput,
  type QuizQuestionType,
  type VersionContent,
} from '@/lib/api/artifacts'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import { confirmActionMachine, useMachine } from '@/lib/state-machine'

export const artifactsListKey = (userId: string, typeFilter: ArtifactTypeFilter, includeArchived: boolean) => ['artifacts-list', userId, typeFilter, includeArchived] as const
export const artifactKey = (userId: string, artifactId: string) => ['artifact', userId, artifactId] as const
export const artifactVersionsKey = (userId: string, artifactId: string) => ['artifact-versions', userId, artifactId] as const
export const artifactVersionKey = (userId: string, artifactId: string, versionId: string) => ['artifact-version', userId, artifactId, versionId] as const
export const artifactGenerationKey = (userId: string, jobId: string) => ['artifact-generation', userId, jobId] as const

export type ArtifactTypeFilter = 'ALL' | ArtifactType

/** A quiz generation or question replacement being followed, so leaving the screen does not lose it. Memory only. */
export type PendingArtifactGeneration = { jobId: string; artifactId: string; mode: 'CREATE' | 'REGENERATE' }

export type ArtifactsValue = {
  online: boolean
  pending: PendingArtifactGeneration | null
  trackGeneration: (pending: PendingArtifactGeneration) => void
  clearGeneration: () => void
}

export const ArtifactsContext = createFeatureContext<ArtifactsValue>('Artifacts')

/** Connection state plus the generation being followed. Runs once, in `ArtifactsProvider`. */
export function useArtifactsState(): ArtifactsValue {
  const online = useOnlineStatus()
  const [pending, setPending] = useState<PendingArtifactGeneration | null>(null)
  const trackGeneration = useCallback((next: PendingArtifactGeneration) => setPending(next), [])
  const clearGeneration = useCallback(() => setPending(null), [])
  return useMemo<ArtifactsValue>(() => ({ online, pending, trackGeneration, clearGeneration }), [online, pending, trackGeneration, clearGeneration])
}

/** The shared artifacts state. Must be used inside `WorkspaceProviders`. */
export function useArtifacts(): ArtifactsValue {
  return useFeatureContext(ArtifactsContext)
}

type FollowedGeneration = {
  generation: ArtifactGeneration | null
  status: ListStatus
  /** Live "N questions ready…" copy while the generation runs, else the state copy. */
  progress: string | null
  /** A friendly failure once the generation stops failed, for the view to render with a retry. */
  failure: unknown
  /** True when the learner canceled this generation (CANCELED carries no failure code). */
  canceled: boolean
  cancel: () => Promise<void>
  cancelling: boolean
  cancelError: unknown
  clearCancelError: () => void
}

/**
 * Follows one pending generation: the live SSE stream first, polling when the
 * stream can't be used or closes early. Stream events merge into the cached
 * generation (states replace, batches append by id); a `done` event or a
 * terminal poll refreshes the artifact, its versions, and the lists. The
 * stream aborts on unmount or when the pending job changes (no leaks).
 */
function useFollowedGeneration(pending: PendingArtifactGeneration | null): FollowedGeneration {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { online } = useArtifacts()
  const jobId = pending?.jobId ?? null
  const artifactId = pending?.artifactId ?? null
  /** Jobs whose stream handed over to polling (timeout, error, or no EventSource). */
  const [polledJobs, setPolledJobs] = useState<readonly string[]>([])
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<unknown>(null)

  const polling = jobId !== null && (typeof EventSource === 'undefined' || polledJobs.includes(jobId))
  const query = useQuery({
    queryKey: jobId ? artifactGenerationKey(user.id, jobId) : ['artifact-generation', user.id, 'idle'],
    queryFn: ({ signal }) => artifactsApi.generation(jobId ?? '', signal),
    enabled: jobId !== null,
    refetchInterval: (item) => (item.state.data && polling && generationOutcome(item.state.data.state) === 'pending' ? ARTIFACT_GENERATION_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const generation = jobId ? query.data ?? null : null

  useEffect(() => {
    if (!jobId || !artifactId || !online || polling) return
    const controller = new AbortController()
    void streamArtifactGeneration(jobId, (event) => {
      if (event.type === 'state') {
        client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, jobId), (current) => (current
          ? {
            ...current,
            state: event.state,
            progress: event.progress,
            ...(event.stateVersion !== undefined ? { stateVersion: event.stateVersion } : {}),
            ...(event.clarification ? { clarification: event.clarification } : {}),
          }
          : current))
      } else if (event.type === 'batch') {
        client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, jobId), (current) => {
          if (!current || current.preview.some((entry) => entry.batch === event.batch.batch)) return current
          return { ...current, preview: [...current.preview, event.batch] }
        })
      } else if (event.type === 'done') {
        const resolvedArtifactId = event.artifactId || artifactId
        client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, jobId), (current) => (current
          ? {
            ...current,
            state: event.state,
            artifactId: resolvedArtifactId,
            versionId: event.versionId,
            failureCode: event.failureCode,
            reused: event.reused,
          }
          : current))
        void client.invalidateQueries({ queryKey: artifactGenerationKey(user.id, jobId) })
        void client.invalidateQueries({ queryKey: artifactKey(user.id, resolvedArtifactId) })
        void client.invalidateQueries({ queryKey: artifactVersionsKey(user.id, resolvedArtifactId) })
        if (resolvedArtifactId !== artifactId) void client.invalidateQueries({ queryKey: artifactKey(user.id, artifactId) })
        void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
      }
    }, controller.signal).then((result) => {
      if (result === 'fallback' && !controller.signal.aborted) {
        setPolledJobs((current) => (current.includes(jobId) ? current : [...current, jobId]))
      }
    })
    return () => controller.abort()
    // The queries refresh on their own once the stream hands over or delivers `done`.
  }, [user.id, jobId, artifactId, online, polling, client])

  // A terminal poll refreshes the same reads the `done` event does.
  const terminal = generation && generationOutcome(generation.state) !== 'pending'
  useEffect(() => {
    if (!terminal || !jobId || !artifactId) return
    void client.invalidateQueries({ queryKey: artifactKey(user.id, artifactId) })
    void client.invalidateQueries({ queryKey: artifactVersionsKey(user.id, artifactId) })
    void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
  }, [user.id, terminal, jobId, artifactId, client])

  const cancel = useCallback(async () => {
    if (!jobId || cancelling) return
    setCancelling(true)
    setCancelError(null)
    try {
      const stopped = await artifactsApi.cancel(jobId)
      client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, jobId), stopped)
      if (artifactId) {
        void client.invalidateQueries({ queryKey: artifactKey(user.id, artifactId) })
        void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
      }
    } catch (failure) {
      setCancelError(failure)
    } finally {
      setCancelling(false)
    }
  }, [user.id, jobId, artifactId, cancelling, client])

  const clearCancelError = useCallback(() => setCancelError(null), [])

  return useMemo<FollowedGeneration>(() => {
    const outcome = generation ? generationOutcome(generation.state) : null
    const code = generation && outcome === 'failed' ? generationFailureCode(generation) : null
    return {
      generation,
      status: { loading: query.isPending, error: query.isError ? query.error : null, retry: () => void query.refetch() },
      progress: generation && outcome === 'pending' ? generationProgressLine(generation) : null,
      failure: code ? new ApiError(500, code, null, null) : null,
      canceled: generation?.state === 'CANCELED',
      cancel,
      cancelling,
      cancelError,
      clearCancelError,
    }
  }, [generation, query, cancel, cancelling, cancelError, clearCancelError])
}

export type ArtifactsListValue = {
  online: boolean
  typeFilter: ArtifactTypeFilter
  setTypeFilter: (filter: ArtifactTypeFilter) => void
  includeArchived: boolean
  setIncludeArchived: (include: boolean) => void
  items: Artifact[]
  listStatus: ListStatus
}

/** The quizzes-and-decks list: type filter, archived toggle, and cursor paging. The view only draws this state. */
export function useArtifactsList(): ArtifactsListValue {
  const user = useCurrentUser()
  const { online } = useArtifacts()
  const [typeFilter, setTypeFilter] = useState<ArtifactTypeFilter>('ALL')
  const [includeArchived, setIncludeArchived] = useState(false)
  const query = useInfiniteQuery({
    queryKey: artifactsListKey(user.id, typeFilter, includeArchived),
    queryFn: ({ signal, pageParam }) => artifactsApi.list({
      ...(typeFilter === 'ALL' ? {} : { type: typeFilter }),
      ...(includeArchived ? { includeArchived: true } : {}),
      ...(pageParam ? { cursor: pageParam } : {}),
    }, signal),
    initialPageParam: '',
    getNextPageParam: (last) => artifactListCursor(last) ?? undefined,
    meta: { silentErrors: true },
  })
  const items = useMemo(() => (query.data?.pages ?? []).flatMap((page) => page.items), [query.data])
  return useMemo<ArtifactsListValue>(() => ({
    online,
    typeFilter,
    setTypeFilter,
    includeArchived,
    setIncludeArchived,
    items,
    listStatus: {
      loading: query.isPending,
      error: query.isError ? query.error : null,
      retry: () => void query.refetch(),
      hasMore: query.hasNextPage,
      loadMore: () => void query.fetchNextPage(),
      loadingMore: query.isFetchingNextPage,
    },
  }), [online, typeFilter, includeArchived, items, query])
}

export type ArtifactDetailValue = {
  online: boolean
  artifact: Artifact | null
  artifactStatus: ListStatus
  /** Where the Take/Review/Open button opens. Null until the artifact loads. */
  openView: `quiz:${string}` | `deck:${string}` | `guide:${string}` | `roadmap:${string}` | `lesson:${string}` | null
  versions: ArtifactVersion[]
  versionsStatus: ListStatus
  selectedVersionId: string | null
  selectVersion: (versionId: string) => void
  /** True when the shown version is the artifact's current one. */
  showingCurrent: boolean
  versionContent: VersionContent | null
  versionStatus: ListStatus
  /** Replacing questions (quizzes with a current version only): pick 1–8, confirm, then follow the progress. */
  regenState: 'idle' | 'confirming' | 'working' | 'failed'
  pickedQuestionIds: readonly string[]
  toggleQuestionId: (questionId: string) => void
  canRegen: boolean
  requestRegen: () => void
  cancelRegen: () => void
  confirmRegen: () => Promise<void>
  regenError: unknown
  regenProgress: string | null
  regenCanceled: boolean
  cancelRegenGeneration: () => Promise<void>
  cancellingRegen: boolean
  archiveState: 'idle' | 'confirming' | 'working'
  archiveError: unknown
  clearArchiveError: () => void
  requestArchive: () => void
  cancelArchive: () => void
  confirmArchive: () => Promise<void>
  deleteState: 'idle' | 'confirming' | 'working'
  requestDelete: () => void
  cancelDelete: () => void
  confirmDelete: () => Promise<void>
  deleteError: unknown
  backToList: () => void
}

/**
 * One artifact: metadata, versions with public content, question replacement,
 * archive, and delete. Generated text is rendered as text by the view; this
 * only fetches it and runs the actions.
 */
export function useArtifactDetail(artifactId: string): ArtifactDetailValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { navigate } = useNavigation()
  const { online, pending, trackGeneration, clearGeneration } = useArtifacts()

  const artifactQuery = useQuery({
    queryKey: artifactKey(user.id, artifactId),
    queryFn: ({ signal }) => artifactsApi.get(artifactId, signal),
    meta: { silentErrors: true },
  })
  const artifact = artifactQuery.data ?? null

  const versionsQuery = useQuery({
    queryKey: artifactVersionsKey(user.id, artifactId),
    queryFn: ({ signal }) => artifactsApi.versions(artifactId, signal),
    meta: { silentErrors: true },
  })
  const versions = useMemo(() => versionsQuery.data?.items ?? [], [versionsQuery.data])

  const [pickedVersionId, setPickedVersionId] = useState<string | null>(null)
  const [droppedVersionId, setDroppedVersionId] = useState<string | null>(null)
  const selectedVersionId = selectVersionId(versions, pickedVersionId === droppedVersionId ? null : pickedVersionId)
  const versionQuery = useQuery({
    queryKey: selectedVersionId ? artifactVersionKey(user.id, artifactId, selectedVersionId) : ['artifact-version', user.id, 'idle'],
    queryFn: ({ signal }) => artifactsApi.version(artifactId, selectedVersionId ?? '', signal),
    enabled: selectedVersionId !== null,
    meta: { silentErrors: true },
  })
  // A version read that 404s (superseded mid-read) drops the pick, so the newest listed version shows.
  // Adjusted during render from the failed version id, so no effect is needed.
  if (isApiError(versionQuery.error, 'ARTIFACT_VERSION_NOT_FOUND') && selectedVersionId !== null && droppedVersionId !== selectedVersionId) {
    setDroppedVersionId(selectedVersionId)
  }

  const selectVersion = useCallback((versionId: string) => setPickedVersionId(versionId), [])

  const regenPending = pending?.mode === 'REGENERATE' && pending.artifactId === artifactId ? pending : null
  const followed = useFollowedGeneration(regenPending)
  const regenMachine = useMachine(confirmActionMachine, { tag: 'idle', error: null })
  const [pickedQuestionIds, setPickedQuestionIds] = useState<readonly string[]>([])

  // A finished replacement publishes a new version: follow it with fresh reads.
  const regenOutcome = followed.generation ? generationOutcome(followed.generation.state) : null
  useEffect(() => {
    if (!regenPending || regenOutcome === 'pending' || regenOutcome === null) return
    if (regenOutcome === 'ready') {
      clearGeneration()
      regenMachine.dispatch({ type: 'SUCCEED' })
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear selected question ids when replacement succeeds
      setPickedQuestionIds([])
      setPickedVersionId(generationVersionId(followed.generation as ArtifactGeneration) ?? null)
      void client.invalidateQueries({ queryKey: artifactVersionsKey(user.id, artifactId) })
    } else {
      regenMachine.dispatch({ type: 'FAIL', error: followed.failure })
    }
  }, [regenPending, regenOutcome, followed.generation, followed.failure, clearGeneration, regenMachine.dispatch, client, user.id, artifactId])

  const toggleQuestionId = useCallback((questionId: string) => {
    setPickedQuestionIds((current) => {
      if (current.includes(questionId)) return current.filter((entry) => entry !== questionId)
      if (current.length >= ARTIFACT_REGEN_MAX) return current
      return [...current, questionId]
    })
  }, [])
  const requestRegen = useCallback(() => regenMachine.dispatch({ type: 'REQUEST' }), [regenMachine.dispatch])
  const cancelRegen = useCallback(() => regenMachine.dispatch({ type: 'CANCEL' }), [regenMachine.dispatch])
  const confirmRegen = useCallback(async () => {
    if (pickedQuestionIds.length === 0 || regenMachine.state.tag === 'working') return
    const run = regenMachine.beginEpoch()
    regenMachine.dispatch({ type: 'CONFIRM' })
    try {
      // One key per Replace press; a same-key retry replays the same replacement.
      const accepted = await artifactsApi.regenerate(artifactId, [...pickedQuestionIds], newIdempotencyKey())
      if (!run.isCurrent()) return
      client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, accepted.generation.id), accepted.generation)
      trackGeneration({ jobId: accepted.generation.id, artifactId, mode: 'REGENERATE' })
    } catch (failure) {
      if (!run.isCurrent()) return
      if (isApiError(failure, 'ARTIFACT_NOT_READY') || isApiError(failure, 'ARTIFACT_QUESTIONS_INVALID')) {
        void client.invalidateQueries({ queryKey: artifactKey(user.id, artifactId) })
        void client.invalidateQueries({ queryKey: artifactVersionsKey(user.id, artifactId) })
      }
      regenMachine.dispatch({ type: 'FAIL', error: failure })
    }
  }, [pickedQuestionIds, regenMachine, artifactId, user.id, trackGeneration, client])

  const archiveMachine = useMachine(confirmActionMachine, { tag: 'idle', error: null })
  const clearArchiveError = useCallback(() => archiveMachine.dispatch({ type: 'CLEAR_ERROR' }), [archiveMachine.dispatch])
  const requestArchive = useCallback(() => archiveMachine.dispatch({ type: 'REQUEST' }), [archiveMachine.dispatch])
  const cancelArchive = useCallback(() => archiveMachine.dispatch({ type: 'CANCEL' }), [archiveMachine.dispatch])
  const confirmArchive = useCallback(async () => {
    if (archiveMachine.state.tag === 'working') return
    const run = archiveMachine.beginEpoch()
    archiveMachine.dispatch({ type: 'CONFIRM' })
    try {
      const archived = await artifactsApi.archive(artifactId)
      if (!run.isCurrent()) return
      client.setQueryData<Artifact>(artifactKey(user.id, artifactId), archived)
      void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
      archiveMachine.dispatch({ type: 'SUCCEED' })
    } catch (failure) {
      if (!run.isCurrent()) return
      archiveMachine.dispatch({ type: 'FAIL', error: failure })
    }
  }, [archiveMachine, artifactId, user.id, client])

  const deleteMachine = useMachine(confirmActionMachine, { tag: 'idle', error: null })
  const requestDelete = useCallback(() => deleteMachine.dispatch({ type: 'REQUEST' }), [deleteMachine.dispatch])
  const cancelDelete = useCallback(() => deleteMachine.dispatch({ type: 'CANCEL' }), [deleteMachine.dispatch])
  const confirmDelete = useCallback(async () => {
    if (deleteMachine.state.tag === 'working') return
    const run = deleteMachine.beginEpoch()
    deleteMachine.dispatch({ type: 'CONFIRM' })
    try {
      await artifactsApi.remove(artifactId)
      if (!run.isCurrent()) return
      if (pending?.artifactId === artifactId) clearGeneration()
      void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
      deleteMachine.dispatch({ type: 'SUCCEED' })
      navigate('artifacts')
    } catch (failure) {
      if (!run.isCurrent()) return
      deleteMachine.dispatch({ type: 'FAIL', error: failure })
    }
  }, [deleteMachine, artifactId, user.id, pending, clearGeneration, client, navigate])

  const backToList = useCallback(() => navigate('artifacts'), [navigate])

  return useMemo<ArtifactDetailValue>(() => ({
    online,
    artifact,
    artifactStatus: { loading: artifactQuery.isPending, error: artifactQuery.isError ? artifactQuery.error : null, retry: () => void artifactQuery.refetch() },
    openView: artifact ? artifactOpenView(artifact) : null,
    versions,
    versionsStatus: { loading: versionsQuery.isPending, error: versionsQuery.isError ? versionsQuery.error : null, retry: () => void versionsQuery.refetch() },
    selectedVersionId,
    selectVersion,
    showingCurrent: artifact !== null && selectedVersionId !== null && isCurrentVersion(artifact, selectedVersionId),
    versionContent: versionQuery.data && selectedVersionId && versionQuery.data.id === selectedVersionId ? versionQuery.data : null,
    versionStatus: { loading: versionQuery.isPending, error: versionQuery.isError ? versionQuery.error : null, retry: () => void versionQuery.refetch() },
    regenState: regenMachine.state.tag,
    pickedQuestionIds,
    toggleQuestionId,
    canRegen: pickedQuestionIds.length >= 1 && pickedQuestionIds.length <= ARTIFACT_REGEN_MAX,
    requestRegen,
    cancelRegen,
    confirmRegen,
    regenError: regenMachine.state.error ?? followed.failure ?? followed.cancelError ?? (followed.status.error ?? null),
    regenProgress: regenPending ? followed.progress : null,
    regenCanceled: followed.canceled,
    cancelRegenGeneration: followed.cancel,
    cancellingRegen: followed.cancelling,
    archiveState: archiveMachine.state.tag === 'failed' ? 'idle' : archiveMachine.state.tag,
    archiveError: archiveMachine.state.error,
    clearArchiveError,
    requestArchive,
    cancelArchive,
    confirmArchive,
    deleteState: deleteMachine.state.tag === 'failed' ? 'idle' : deleteMachine.state.tag,
    requestDelete,
    cancelDelete,
    confirmDelete,
    deleteError: deleteMachine.state.error,
    backToList,
  }), [online, artifact, artifactQuery, versions, versionsQuery, selectedVersionId, selectVersion, versionQuery, regenMachine.state, pickedQuestionIds, toggleQuestionId, requestRegen, cancelRegen, confirmRegen, followed, regenPending, archiveMachine.state, clearArchiveError, requestArchive, cancelArchive, confirmArchive, deleteMachine.state, requestDelete, cancelDelete, confirmDelete, backToList])
}

/** The generation request as posted, kept so "Try again" resends the same body with a new key. */
type PostedGeneration = { scope: GenerationScope; preferences: QuizPreferencesInput }

export type ArtifactGenerateValue = {
  online: boolean
  scopeKind: ArtifactScopeSelection['kind']
  setScopeKind: (kind: ArtifactScopeSelection['kind']) => void
  scope: ArtifactScopeSelection
  setNoteId: (noteId: string) => void
  setSpaceId: (spaceId: string) => void
  toggleSourceId: (sourceId: string) => void
  preferences: QuizPreferencesForm
  setPreferences: (patch: Partial<QuizPreferencesForm>) => void
  toggleQuestionType: (type: QuizQuestionType) => void
  /** Notes, Spaces, and usable sources the picker draws. */
  noteOptions: { id: string; title: string }[]
  spaceOptions: { id: string; name: string }[]
  sourceOptions: SourceRecord[]
  optionsStatus: ListStatus
  scopeError: string | null
  /** Starts the generation and follows it. Stays on errors for the view to render. */
  generate: () => Promise<void>
  generating: boolean
  generateError: unknown
  clearGenerateError: () => void
  /** Tries the same request again with a fresh idempotency key (retries need a new key). */
  retryGenerate: () => Promise<void>
  generation: ArtifactGeneration | null
  generationStatus: ListStatus
  /** Live progress copy while the generation runs. */
  generationProgress: string | null
  /** A friendly failure once the generation stops, for the view to render with a retry. */
  generationFailure: unknown
  /** True when the learner canceled this generation. */
  generationCanceled: boolean
  cancelGeneration: () => Promise<void>
  cancelling: boolean
  /** The completed quiz id once the generation publishes it. */
  readyArtifactId: string | null
  backToForm: () => void
}

/**
 * The new-quiz screen: scope picker plus preferences, then the generation's
 * live progress until the quiz is ready to take. The form only draws this state.
 */
export function useArtifactGenerate(): ArtifactGenerateValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { online, pending, trackGeneration, clearGeneration } = useArtifacts()
  const { notes, status: notesStatus } = useNotes()
  const { spaces, status: spacesStatus } = useSpaces()
  const { sources, status: sourcesStatus } = useLibrary()

  const [scopeKind, setScopeKind] = useState<ArtifactScopeSelection['kind']>('LIBRARY')
  const [noteId, setNoteId] = useState('')
  const [spaceId, setSpaceId] = useState('')
  const [sourceIds, setSourceIds] = useState<string[]>([])
  const [preferences, setPreferencesState] = useState<QuizPreferencesForm>(DEFAULT_QUIZ_PREFERENCES)
  const [posted, setPosted] = useState<PostedGeneration | null>(null)
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<unknown>(null)

  const scope: ArtifactScopeSelection = useMemo<ArtifactScopeSelection>(() => scopeKind === 'NOTE'
    ? { kind: 'NOTE', noteId }
    : scopeKind === 'SPACE'
      ? { kind: 'SPACE', spaceId }
      : scopeKind === 'SELECTED_SOURCES'
        ? { kind: 'SELECTED_SOURCES', sourceIds }
        : { kind: 'LIBRARY' }, [scopeKind, noteId, spaceId, sourceIds])

  const createPending = pending?.mode === 'CREATE' ? pending : null
  const followed = useFollowedGeneration(createPending)
  const generation = createPending ? followed.generation : null
  // Use generation.artifactId (not the initial placeholder) so duplicate reuse opens the live artifact instead of a deleted placeholder ID.
  const readyArtifactId = createPending && generation && generationOutcome(generation.state) === 'ready' ? generation.artifactId : null

  const post = useCallback(async (scope: GenerationScope, preferences: QuizPreferencesInput) => {
    // One key per Generate press, retried unchanged only by the transport itself.
    const accepted = await artifactsApi.generate(scope, preferences, newIdempotencyKey())
    client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, accepted.generation.id), accepted.generation)
    trackGeneration({ jobId: accepted.generation.id, artifactId: accepted.generation.artifactId, mode: 'CREATE' })
  }, [user.id, client, trackGeneration])

  const buildSelection = useCallback(() => scopeKind === 'NOTE'
    ? { kind: 'NOTE', noteId } as const
    : scopeKind === 'SPACE'
      ? { kind: 'SPACE', spaceId } as const
      : scopeKind === 'SELECTED_SOURCES'
        ? { kind: 'SELECTED_SOURCES', sourceIds } as const
        : { kind: 'LIBRARY' } as const, [scopeKind, noteId, spaceId, sourceIds])

  const generate = useCallback(async () => {
    const scope = buildArtifactScope(buildSelection())
    if (!scope || generating) return
    setGenerating(true)
    setGenerateError(null)
    try {
      const prefs = buildQuizPreferences(preferences)
      setPosted({ scope, preferences: prefs })
      await post(scope, prefs)
    } catch (failure) {
      setGenerateError(failure)
    } finally {
      setGenerating(false)
    }
  }, [buildSelection, preferences, generating, post])

  const retryGenerate = useCallback(async () => {
    if (!posted || generating) return
    setGenerating(true)
    setGenerateError(null)
    try {
      await post(posted.scope, posted.preferences)
    } catch (failure) {
      setGenerateError(failure)
    } finally {
      setGenerating(false)
    }
  }, [posted, generating, post])

  const setPreferences = useCallback((patch: Partial<QuizPreferencesForm>) => setPreferencesState((current) => ({ ...current, ...patch })), [])
  const toggleSourceId = useCallback((sourceId: string) => {
    setSourceIds((current) => (current.includes(sourceId) ? current.filter((entry) => entry !== sourceId) : [...current, sourceId].slice(0, 50)))
  }, [])
  const toggleQuestionType = useCallback((type: QuizQuestionType) => {
    setPreferencesState((current) => ({ ...current, questionTypes: current.questionTypes.includes(type) ? current.questionTypes.filter((entry) => entry !== type) : [...current.questionTypes, type] }))
  }, [])
  const clearGenerateError = useCallback(() => setGenerateError(null), [])
  const backToForm = useCallback(() => { clearGeneration(); setGenerateError(null) }, [clearGeneration])

  return useMemo<ArtifactGenerateValue>(() => {
    const loading = notesStatus.loading || spacesStatus.loading || sourcesStatus.loading
    const error = notesStatus.error ?? spacesStatus.error ?? sourcesStatus.error
    return {
      online,
      scopeKind,
      setScopeKind,
      scope,
      setNoteId,
      setSpaceId,
      toggleSourceId,
      preferences,
      setPreferences,
      toggleQuestionType,
      noteOptions: notes.map((note) => ({ id: note.id, title: note.title || 'Untitled note' })),
      spaceOptions: spaces.filter((space) => space.status === 'ACTIVE').map((space) => ({ id: space.id, name: space.name })),
      sourceOptions: sources.filter(isUsableSource),
      optionsStatus: {
        loading,
        error,
        retry: () => { notesStatus.retry(); spacesStatus.retry(); sourcesStatus.retry() },
      },
      scopeError: artifactScopeSelectionError(scope),
      generate,
      generating,
      generateError,
      clearGenerateError,
      retryGenerate,
      generation,
      generationStatus: followed.status,
      generationProgress: createPending ? followed.progress : null,
      generationFailure: followed.failure ?? followed.cancelError ?? null,
      generationCanceled: followed.canceled,
      cancelGeneration: followed.cancel,
      cancelling: followed.cancelling,
      readyArtifactId,
      backToForm,
    }
  }, [online, scopeKind, scope, notes, spaces, sources, notesStatus, spacesStatus, sourcesStatus, preferences, setPreferences, toggleQuestionType, toggleSourceId, generate, generating, generateError, clearGenerateError, retryGenerate, generation, followed, createPending, readyArtifactId, backToForm])
}
