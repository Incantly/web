'use client'

import { artifactSpaceId } from '@/components/product/assistant/studyCardModel'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createFeatureContext, useFeatureContext } from '@/components/product/features/createFeatureContext'
import { useCurrentUser } from '@/components/product/SessionGate'
import type { ListStatus } from '@/components/product/workspace/views'
import {
  ARTIFACT_GENERATION_POLL_MS,
  artifactScopeSelectionError,
  buildArtifactScope,
  generationFailureCode,
  generationProgressLine,
  selectVersionId,
  type ArtifactScopeKind,
  type ArtifactScopeSelection,
} from '@/components/product/workspace/artifactModel'
import {
  DEFAULT_ROADMAP_PREFERENCES,
  ROADMAP_RETAIN_MAX,
  buildRoadmapPreferences,
  clarificationMachine,
  milestoneProgressMachine,
  milestoneProgressMap,
  lessonPollInterval,
  nextMilestoneStatus,
  roadmapCompletionSummary,
  roadmapGenerationOutcome,
  selectMilestoneId,
  type RoadmapPreferencesForm,
} from '@/components/product/workspace/roadmapModel'
import { isUsableSource, type SourceRecord } from '@/components/product/workspace/model'
import { artifactGenerationKey, artifactKey, artifactVersionKey, artifactVersionsKey } from '@/hooks/use-artifacts'
import { useLibrary } from '@/hooks/use-library'
import { useNavigation } from '@/hooks/use-navigation'
import { useNotes } from '@/hooks/use-notes'
import { useOnlineStatus } from '@/hooks/use-sharing'
import { useSpaces } from '@/hooks/use-spaces'
import {
  artifactsApi,
  type Artifact,
  type ArtifactGeneration,
  type ArtifactVersion,
  type GenerationScope,
} from '@/lib/api/artifacts'
import { ApiError, isApiError } from '@/lib/api/errors'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import {
  roadmapsApi,
  type RoadmapContent,
  type RoadmapLesson,
  type RoadmapMilestoneProgress,
  type RoadmapPreferencesInput,
} from '@/lib/api/roadmaps'
import { confirmActionMachine, useMachine } from '@/lib/state-machine'

export type PendingRoadmapGeneration = { jobId: string; roadmapId: string; mode: 'CREATE' | 'REPLAN' }

export type RoadmapsValue = {
  online: boolean
  pending: PendingRoadmapGeneration | null
  trackGeneration: (next: PendingRoadmapGeneration) => void
  clearGeneration: () => void
}

export const RoadmapsContext = createFeatureContext<RoadmapsValue>('Roadmaps')

export function useRoadmapsState(): RoadmapsValue {
  const online = useOnlineStatus()
  const [pending, setPending] = useState<PendingRoadmapGeneration | null>(null)
  const trackGeneration = useCallback((next: PendingRoadmapGeneration) => setPending(next), [])
  const clearGeneration = useCallback(() => setPending(null), [])
  return useMemo(() => ({ online, pending, trackGeneration, clearGeneration }), [online, pending, trackGeneration, clearGeneration])
}

export function useRoadmaps(): RoadmapsValue {
  return useFeatureContext(RoadmapsContext)
}

export type RoadmapClarificationValue = {
  answers: Record<string, string>
  setAnswer: (questionId: string, answer: string) => void
  /** Sends the answers; resolves true once the generation took them (its cache entry is updated). */
  submit: () => Promise<boolean>
  state: 'idle' | 'submitting' | 'submitted' | 'error'
  error: unknown
  reset: () => void
}

/**
 * Answers one roadmap generation's clarification questions (`POST /v1/artifact-jobs/{id}/clarification`,
 * CAS on `stateVersion`). Shared by the roadmap page and the chat's roadmap card.
 */
export function useRoadmapClarification(jobId: string | null, generation: ArtifactGeneration | null): RoadmapClarificationValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const machine = useMachine(clarificationMachine, { tag: 'idle', error: null })

  const setAnswer = useCallback((questionId: string, answer: string) => {
    setAnswers((cur) => ({ ...cur, [questionId]: answer }))
  }, [])

  const submit = useCallback(async () => {
    if (!jobId || !generation || machine.state.tag === 'submitting') return false
    const run = machine.beginEpoch()
    machine.dispatch({ type: 'SUBMIT' })
    try {
      const updated = await artifactsApi.answerClarification(
        jobId,
        { expectedStateVersion: generation.stateVersion ?? 0, answers },
        newIdempotencyKey(),
      )
      if (!run.isCurrent()) return false
      client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, jobId), updated)
      machine.dispatch({ type: 'SUCCEED' })
      return true
    } catch (failure) {
      if (!run.isCurrent()) return false
      machine.dispatch({ type: 'FAIL', error: failure })
      return false
    }
  }, [jobId, generation, answers, machine, client, user.id])

  const { dispatch } = machine
  const reset = useCallback(() => dispatch({ type: 'RESET' }), [dispatch])

  return useMemo(() => ({ answers, setAnswer, submit, state: machine.state.tag, error: machine.state.error, reset }), [answers, setAnswer, submit, machine.state, reset])
}

export type RoadmapGenerateValue = {
  online: boolean
  scopeKind: ArtifactScopeKind
  setScopeKind: (kind: ArtifactScopeKind) => void
  scope: ArtifactScopeSelection
  setNoteId: (id: string) => void
  setSpaceId: (id: string) => void
  toggleSourceId: (id: string) => void
  preferences: RoadmapPreferencesForm
  setPreferences: (patch: Partial<RoadmapPreferencesForm>) => void
  noteOptions: { id: string; title: string }[]
  spaceOptions: { id: string; name: string }[]
  sourceOptions: SourceRecord[]
  optionsStatus: ListStatus
  scopeError: string | null
  generate: () => Promise<void>
  generating: boolean
  generateError: unknown
  clearGenerateError: () => void
  retryGenerate: () => Promise<void>
  cancelGeneration: () => Promise<void>
  cancelling: boolean
  generation: ArtifactGeneration | null
  generationStatus: ListStatus
  generationOutcome: 'pending' | 'awaiting_clarification' | 'ready' | 'failed' | 'canceled' | null
  generationProgress: string | null
  generationFailure: unknown
  clarificationAnswers: Record<string, string>
  setClarificationAnswer: (questionId: string, answer: string) => void
  submitClarification: () => Promise<void>
  clarificationState: 'idle' | 'submitting' | 'submitted' | 'error'
  clarificationError: unknown
  readyRoadmapId: string | null
  backToForm: () => void
}

export function useRoadmapGenerate(): RoadmapGenerateValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { online, pending, trackGeneration, clearGeneration } = useRoadmaps()
  const { notes, status: notesStatus } = useNotes()
  const { spaces, status: spacesStatus } = useSpaces()
  const { sources, status: sourcesStatus } = useLibrary()

  const [scopeKind, setScopeKind] = useState<ArtifactScopeKind>('LIBRARY')
  const [noteId, setNoteId] = useState('')
  const [spaceId, setSpaceId] = useState('')
  const [sourceIds, setSourceIds] = useState<string[]>([])
  const [preferences, setPreferencesState] = useState<RoadmapPreferencesForm>(DEFAULT_ROADMAP_PREFERENCES)
  const [posted, setPosted] = useState<{ scope: GenerationScope; preferences: RoadmapPreferencesInput } | null>(null)
  const [generating, setGenerating] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [generateError, setGenerateError] = useState<unknown>(null)

  const scope: ArtifactScopeSelection = useMemo<ArtifactScopeSelection>(() => scopeKind === 'NOTE'
    ? { kind: 'NOTE', noteId }
    : scopeKind === 'SPACE'
      ? { kind: 'SPACE', spaceId }
      : scopeKind === 'SELECTED_SOURCES'
        ? { kind: 'SELECTED_SOURCES', sourceIds }
        : { kind: 'LIBRARY' }, [scopeKind, noteId, spaceId, sourceIds])

  const createPending = pending?.mode === 'CREATE' ? pending : null
  const jobId = createPending?.jobId ?? null
  const genQuery = useQuery({
    queryKey: jobId ? artifactGenerationKey(user.id, jobId) : ['artifact-generation', user.id, 'roadmap-idle'],
    queryFn: ({ signal }) => roadmapsApi.generation(jobId ?? '', signal),
    enabled: jobId !== null,
    refetchInterval: (q) => (q.state.data && roadmapGenerationOutcome(q.state.data.state) === 'pending' ? ARTIFACT_GENERATION_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const generation = jobId ? genQuery.data ?? null : null
  const outcome = generation ? roadmapGenerationOutcome(generation.state) : null
  const readyRoadmapId = createPending && generation && outcome === 'ready' ? generation.artifactId : null
  const clarification = useRoadmapClarification(jobId, generation)

  useEffect(() => {
    if (!readyRoadmapId) return
    void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
  }, [readyRoadmapId, client, user.id])

  const post = useCallback(async (nextScope: GenerationScope, nextPrefs: RoadmapPreferencesInput) => {
    const accepted = await roadmapsApi.generate(nextScope, nextPrefs, newIdempotencyKey())
    client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, accepted.generation.id), accepted.generation)
    trackGeneration({ jobId: accepted.generation.id, roadmapId: accepted.generation.artifactId, mode: 'CREATE' })
  }, [user.id, client, trackGeneration])

  const generate = useCallback(async () => {
    const builtScope = buildArtifactScope(scope)
    if (!builtScope || generating) return
    setGenerating(true)
    setGenerateError(null)
    try {
      const builtPrefs = buildRoadmapPreferences(preferences)
      setPosted({ scope: builtScope, preferences: builtPrefs })
      await post(builtScope, builtPrefs)
    } catch (failure) {
      setGenerateError(failure)
    } finally {
      setGenerating(false)
    }
  }, [scope, preferences, generating, post])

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

  const cancelGeneration = useCallback(async () => {
    if (!jobId || cancelling) return
    setCancelling(true)
    try {
      const stopped = await artifactsApi.cancel(jobId)
      client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, jobId), stopped)
    } catch (failure) {
      setGenerateError(failure)
    } finally {
      setCancelling(false)
    }
  }, [jobId, cancelling, user.id, client])

  const submitClarification = useCallback(async () => { await clarification.submit() }, [clarification])

  const setPreferences = useCallback((patch: Partial<RoadmapPreferencesForm>) => setPreferencesState((cur) => ({ ...cur, ...patch })), [])
  const toggleSourceId = useCallback((id: string) => setSourceIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(0, 50))), [])
  const clearGenerateError = useCallback(() => setGenerateError(null), [])
  const { reset: resetClarification } = clarification
  const backToForm = useCallback(() => { clearGeneration(); resetClarification(); setGenerateError(null) }, [clearGeneration, resetClarification])

  return useMemo<RoadmapGenerateValue>(() => {
    const code = generation && outcome === 'failed' ? generationFailureCode(generation) : null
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
      noteOptions: notes.map((n) => ({ id: n.id, title: n.title || 'Untitled note' })),
      spaceOptions: spaces.filter((s) => s.status === 'ACTIVE').map((s) => ({ id: s.id, name: s.name })),
      sourceOptions: sources.filter(isUsableSource),
      optionsStatus: {
        loading: notesStatus.loading || spacesStatus.loading || sourcesStatus.loading,
        error: notesStatus.error ?? spacesStatus.error ?? sourcesStatus.error,
        retry: () => { notesStatus.retry(); spacesStatus.retry(); sourcesStatus.retry() },
      },
      scopeError: artifactScopeSelectionError(scope),
      generate,
      generating,
      generateError,
      clearGenerateError,
      retryGenerate,
      cancelGeneration,
      cancelling,
      generation,
      generationStatus: { loading: genQuery.isPending, error: genQuery.isError ? genQuery.error : null, retry: () => void genQuery.refetch() },
      generationOutcome: outcome,
      generationProgress: generation && outcome === 'pending' ? generationProgressLine(generation) : null,
      generationFailure: code ? new ApiError(500, code, null, null) : null,
      clarificationAnswers: clarification.answers,
      setClarificationAnswer: clarification.setAnswer,
      submitClarification,
      clarificationState: clarification.state,
      clarificationError: clarification.error,
      readyRoadmapId,
      backToForm,
    }
  }, [online, scopeKind, scope, preferences, setPreferences, toggleSourceId, notes, spaces, sources, notesStatus, spacesStatus, sourcesStatus, generate, generating, generateError, clearGenerateError, retryGenerate, cancelGeneration, cancelling, generation, genQuery, outcome, clarification, submitClarification, readyRoadmapId, backToForm])
}

export type RoadmapDetailValue = {
  online: boolean
  artifact: Artifact | null
  artifactStatus: ListStatus
  versions: ArtifactVersion[]
  selectedVersionId: string | null
  selectVersion: (versionId: string) => void
  roadmap: RoadmapContent | null
  versionStatus: ListStatus
  progressById: Record<string, RoadmapMilestoneProgress>
  completion: { done: number; total: number; percent: number }
  savingMilestoneId: string | null
  progressError: unknown
  clearProgressError: () => void
  toggleMilestone: (milestoneId: string) => Promise<void>
  retainedIds: readonly string[]
  toggleRetainedId: (milestoneId: string) => void
  replanHours: string
  setReplanHours: (value: string) => void
  replanDeadline: string
  setReplanDeadline: (value: string) => void
  replanState: 'idle' | 'confirming' | 'working' | 'failed'
  requestReplan: () => void
  cancelReplan: () => void
  confirmReplan: () => Promise<void>
  replanError: unknown
  replanProgress: string | null
  /** The step shown in the lesson pane. */
  selectedMilestoneId: string | null
  selectMilestone: (milestoneId: string) => void
  goBack: () => void
}

export function useRoadmapDetail(roadmapId: string): RoadmapDetailValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { openStudy } = useNavigation()
  const { online, pending, trackGeneration, clearGeneration } = useRoadmaps()

  const artifactQuery = useQuery({
    queryKey: artifactKey(user.id, roadmapId),
    queryFn: ({ signal }) => artifactsApi.get(roadmapId, signal),
    meta: { silentErrors: true },
  })
  const versionsQuery = useQuery({
    queryKey: artifactVersionsKey(user.id, roadmapId),
    queryFn: ({ signal }) => artifactsApi.versions(roadmapId, signal),
    meta: { silentErrors: true },
  })
  const versions = useMemo(() => versionsQuery.data?.items ?? [], [versionsQuery.data])
  const [pickedVersionId, setPickedVersionId] = useState<string | null>(null)
  const selectedVersionId = selectVersionId(versions, pickedVersionId)
  const versionQuery = useQuery({
    queryKey: selectedVersionId ? artifactVersionKey(user.id, roadmapId, selectedVersionId) : ['artifact-version', user.id, 'roadmap-idle'],
    queryFn: ({ signal }) => artifactsApi.version(roadmapId, selectedVersionId ?? '', signal),
    enabled: selectedVersionId !== null,
    meta: { silentErrors: true },
  })
  const roadmap = versionQuery.data?.roadmap ?? null

  const progressById = useMemo(() => (roadmap ? milestoneProgressMap(roadmap) : {}), [roadmap])
  const completion = useMemo(() => (roadmap ? roadmapCompletionSummary(roadmap) : { done: 0, total: 0, percent: 0 }), [roadmap])

  const progressMachine = useMachine(milestoneProgressMachine, { tag: 'idle', milestoneId: null, error: null })
  const toggleMilestone = useCallback(async (milestoneId: string) => {
    if (!selectedVersionId || !roadmap || progressMachine.state.tag === 'saving') return
    const current = progressById[milestoneId]
    const nextStatus = nextMilestoneStatus(current?.status ?? 'NOT_STARTED')
    const run = progressMachine.beginEpoch()
    progressMachine.dispatch({ type: 'TOGGLE', milestoneId })
    try {
      await roadmapsApi.updateProgress(
        roadmapId,
        milestoneId,
        { versionId: selectedVersionId, status: nextStatus, expectedStateVersion: current?.stateVersion ?? 0 },
        newIdempotencyKey(),
      )
      if (!run.isCurrent()) return
      progressMachine.dispatch({ type: 'SUCCEED' })
      void client.invalidateQueries({ queryKey: artifactVersionKey(user.id, roadmapId, selectedVersionId) })
    } catch (failure) {
      if (!run.isCurrent()) return
      if (isApiError(failure, 'ROADMAP_PROGRESS_CHANGED') || isApiError(failure, 'ROADMAP_VERSION_CHANGED')) {
        void client.invalidateQueries({ queryKey: artifactVersionKey(user.id, roadmapId, selectedVersionId) })
        void client.invalidateQueries({ queryKey: artifactVersionsKey(user.id, roadmapId) })
        progressMachine.dispatch({ type: 'CONFLICT', error: failure })
      } else {
        progressMachine.dispatch({ type: 'FAIL', error: failure })
      }
    }
  }, [selectedVersionId, roadmap, progressById, progressMachine, roadmapId, client, user.id])

  const [retainedIds, setRetainedIds] = useState<readonly string[]>([])
  const [replanHours, setReplanHours] = useState('')
  const [replanDeadline, setReplanDeadline] = useState('')
  const replanMachine = useMachine(confirmActionMachine, { tag: 'idle', error: null })
  const replanPending = pending?.mode === 'REPLAN' && pending.roadmapId === roadmapId ? pending : null
  const replanQuery = useQuery({
    queryKey: replanPending ? artifactGenerationKey(user.id, replanPending.jobId) : ['artifact-generation', user.id, 'roadmap-replan-idle'],
    queryFn: ({ signal }) => roadmapsApi.generation(replanPending?.jobId ?? '', signal),
    enabled: replanPending !== null,
    refetchInterval: (q) => (q.state.data && roadmapGenerationOutcome(q.state.data.state) === 'pending' ? ARTIFACT_GENERATION_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const replanGen = replanPending ? replanQuery.data ?? null : null
  const replanOutcome = replanGen ? roadmapGenerationOutcome(replanGen.state) : null

  useEffect(() => {
    if (!replanPending || replanOutcome === 'pending' || replanOutcome === null) return
    if (replanOutcome === 'ready') {
      clearGeneration()
      replanMachine.dispatch({ type: 'SUCCEED' })
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear selection on replan publish
      setRetainedIds([])
      setPickedVersionId(null)
      void client.invalidateQueries({ queryKey: artifactKey(user.id, roadmapId) })
      void client.invalidateQueries({ queryKey: artifactVersionsKey(user.id, roadmapId) })
    } else {
      clearGeneration()
      const code = replanGen ? generationFailureCode(replanGen) : null
      replanMachine.dispatch({ type: 'FAIL', error: code ? new ApiError(500, code, null, null) : null })
    }
  }, [replanPending, replanOutcome, replanGen, clearGeneration, replanMachine.dispatch, client, user.id, roadmapId])

  const toggleRetainedId = useCallback((milestoneId: string) => {
    setRetainedIds((cur) => (cur.includes(milestoneId) ? cur.filter((x) => x !== milestoneId) : [...cur, milestoneId].slice(0, ROADMAP_RETAIN_MAX)))
  }, [])
  const requestReplan = useCallback(() => replanMachine.dispatch({ type: 'REQUEST' }), [replanMachine.dispatch])
  const cancelReplan = useCallback(() => replanMachine.dispatch({ type: 'CANCEL' }), [replanMachine.dispatch])
  const confirmReplan = useCallback(async () => {
    if (!selectedVersionId || replanMachine.state.tag === 'working') return
    const run = replanMachine.beginEpoch()
    replanMachine.dispatch({ type: 'CONFIRM' })
    try {
      const prefs = buildRoadmapPreferences({
        ...DEFAULT_ROADMAP_PREFERENCES,
        startingLevel: '',
        hoursPerWeek: replanHours,
        deadline: replanDeadline,
      })
      const accepted = await roadmapsApi.replan(
        roadmapId,
        { baseVersionId: selectedVersionId, retainedMilestoneIds: [...retainedIds], preferences: prefs },
        newIdempotencyKey(),
      )
      if (!run.isCurrent()) return
      client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, accepted.generation.id), accepted.generation)
      trackGeneration({ jobId: accepted.generation.id, roadmapId, mode: 'REPLAN' })
    } catch (failure) {
      if (!run.isCurrent()) return
      replanMachine.dispatch({ type: 'FAIL', error: failure })
    }
  }, [selectedVersionId, replanMachine, replanHours, replanDeadline, roadmapId, retainedIds, client, user.id, trackGeneration])

  const clearProgressError = useCallback(() => progressMachine.dispatch({ type: 'CLEAR' }), [progressMachine.dispatch])
  const [pickedMilestoneId, setPickedMilestoneId] = useState<string | null>(null)
  const selectedMilestoneId = roadmap ? selectMilestoneId(roadmap, pickedMilestoneId) : null
  const spaceId = artifactQuery.data?.spaceId ?? null
  const goBack = useCallback(() => openStudy(spaceId), [openStudy, spaceId])

  return useMemo<RoadmapDetailValue>(() => ({
    online,
    artifact: artifactQuery.data ?? null,
    artifactStatus: { loading: artifactQuery.isPending, error: artifactQuery.isError ? artifactQuery.error : null, retry: () => void artifactQuery.refetch() },
    versions,
    selectedVersionId,
    selectVersion: setPickedVersionId,
    roadmap,
    versionStatus: { loading: versionQuery.isPending, error: versionQuery.isError ? versionQuery.error : null, retry: () => void versionQuery.refetch() },
    progressById,
    completion,
    savingMilestoneId: progressMachine.state.tag === 'saving' ? progressMachine.state.milestoneId : null,
    progressError: progressMachine.state.error,
    clearProgressError,
    toggleMilestone,
    retainedIds,
    toggleRetainedId,
    replanHours,
    setReplanHours,
    replanDeadline,
    setReplanDeadline,
    replanState: replanMachine.state.tag,
    requestReplan,
    cancelReplan,
    confirmReplan,
    replanError: replanMachine.state.error ?? (replanQuery.isError ? replanQuery.error : null),
    replanProgress: replanPending && replanGen && replanOutcome === 'pending' ? generationProgressLine(replanGen) : null,
    selectedMilestoneId,
    selectMilestone: setPickedMilestoneId,
    goBack,
  }), [online, artifactQuery, versions, selectedVersionId, roadmap, versionQuery, progressById, completion, progressMachine.state, clearProgressError, toggleMilestone, retainedIds, toggleRetainedId, replanHours, replanDeadline, replanMachine.state, requestReplan, cancelReplan, confirmReplan, replanQuery, replanPending, replanGen, replanOutcome, selectedMilestoneId, goBack])
}

export const roadmapLessonKey = (userId: string, roadmapId: string, milestoneId: string) => ['roadmap-lesson', userId, roadmapId, milestoneId] as const

export type RoadmapLessonValue = {
  lesson: RoadmapLesson | null
  status: ListStatus
  /** Writes the lesson again after a failure. */
  retry: () => Promise<void>
  busy: 'note' | 'cards' | 'retry' | null
  error: unknown
  clearError: () => void
  openAsNote: () => Promise<void>
  makeFlashcards: () => Promise<void>
}

/** One step's lesson. Opening a step with no lesson starts writing it; the query polls until it is ready. */
export function useRoadmapLesson(roadmapId: string, milestoneId: string | null): RoadmapLessonValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { navigate } = useNavigation()
  const [action, setAction] = useState<{ busy: RoadmapLessonValue['busy']; error: unknown }>({ busy: null, error: null })
  const key = roadmapLessonKey(user.id, roadmapId, milestoneId ?? '')
  const query = useQuery({
    queryKey: key,
    enabled: milestoneId !== null,
    queryFn: async ({ signal }) => {
      try {
        return await roadmapsApi.lesson(roadmapId, milestoneId ?? '', signal)
      } catch (failure) {
        if (isApiError(failure, 'ROADMAP_LESSON_NOT_FOUND')) return roadmapsApi.startLesson(roadmapId, milestoneId ?? '')
        throw failure
      }
    },
    refetchInterval: (q) => (q.state.status === 'error' ? false : lessonPollInterval(q.state.data)),
    meta: { silentErrors: true },
  })

  const run = useCallback(async (busy: 'note' | 'cards' | 'retry', work: () => Promise<void>) => {
    setAction({ busy, error: null })
    try {
      await work()
      setAction({ busy: null, error: null })
    } catch (failure) {
      setAction({ busy: null, error: failure })
    }
  }, [])

  const retry = useCallback(() => run('retry', async () => {
    if (!milestoneId) return
    client.setQueryData<RoadmapLesson>(key, await roadmapsApi.startLesson(roadmapId, milestoneId))
  }), [run, client, key, roadmapId, milestoneId])

  const openAsNote = useCallback(() => run('note', async () => {
    if (!milestoneId) return
    const { noteId } = await roadmapsApi.lessonNote(roadmapId, milestoneId)
    void client.invalidateQueries({ queryKey: key })
    navigate(`note:${noteId}`)
  }), [run, client, key, roadmapId, milestoneId, navigate])

  const makeFlashcards = useCallback(() => run('cards', async () => {
    if (!milestoneId) return
    const { artifactId } = await roadmapsApi.stepFlashcards(roadmapId, milestoneId)
    void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
    navigate(`deck:${artifactId}`)
  }), [run, client, roadmapId, milestoneId, navigate, user.id])

  const clearError = useCallback(() => setAction((cur) => ({ ...cur, error: null })), [])

  return {
    lesson: query.data ?? null,
    status: { loading: query.isPending && milestoneId !== null, error: query.isError ? query.error : null, retry: () => void query.refetch() },
    retry,
    busy: action.busy,
    error: action.error,
    clearError,
    openAsNote,
    makeFlashcards,
  }
}
