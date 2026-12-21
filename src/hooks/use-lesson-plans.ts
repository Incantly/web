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
  DEFAULT_LESSON_PLAN_PREFERENCES,
  buildLessonPlanPreferences,
  lessonPlanFormError,
  lessonPlanGenerationOutcome,
  lessonRegenMachine,
  type LessonPlanPreferencesForm,
  type LessonRegenTarget,
} from '@/components/product/workspace/lessonPlanModel'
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
} from '@/lib/api/artifacts'
import { ApiError } from '@/lib/api/errors'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import {
  lessonPlansApi,
  type ActivityKind,
  type AssessmentKind,
  type LessonPlanContent,
  type LessonPlanPreferencesInput,
  type LessonPlanScope,
} from '@/lib/api/lessonPlans'
import { useMachine } from '@/lib/state-machine'

export type PendingLessonPlanGeneration = { jobId: string; lessonPlanId: string; mode: 'CREATE' | 'REGENERATE' | 'RESUME' }

export type LessonPlansValue = {
  online: boolean
  pending: PendingLessonPlanGeneration | null
  trackGeneration: (next: PendingLessonPlanGeneration) => void
  clearGeneration: () => void
}

export const LessonPlansContext = createFeatureContext<LessonPlansValue>('LessonPlans')

export function useLessonPlansState(): LessonPlansValue {
  const online = useOnlineStatus()
  const [pending, setPending] = useState<PendingLessonPlanGeneration | null>(null)
  const trackGeneration = useCallback((next: PendingLessonPlanGeneration) => setPending(next), [])
  const clearGeneration = useCallback(() => setPending(null), [])
  return useMemo(() => ({ online, pending, trackGeneration, clearGeneration }), [online, pending, trackGeneration, clearGeneration])
}

export function useLessonPlans(): LessonPlansValue {
  return useFeatureContext(LessonPlansContext)
}

export type LessonPlanGenerateValue = {
  online: boolean
  scopeKind: ArtifactScopeKind
  setScopeKind: (kind: ArtifactScopeKind) => void
  scope: ArtifactScopeSelection
  setNoteId: (id: string) => void
  setSpaceId: (id: string) => void
  toggleSourceId: (id: string) => void
  preferences: LessonPlanPreferencesForm
  setPreferences: (patch: Partial<LessonPlanPreferencesForm>) => void
  toggleActivityKind: (kind: ActivityKind) => void
  toggleAssessmentKind: (kind: AssessmentKind) => void
  noteOptions: { id: string; title: string }[]
  spaceOptions: { id: string; name: string }[]
  sourceOptions: SourceRecord[]
  optionsStatus: ListStatus
  formError: string | null
  generate: () => Promise<void>
  generating: boolean
  generateError: unknown
  clearGenerateError: () => void
  retryGenerate: () => Promise<void>
  resumeGeneration: () => Promise<void>
  resuming: boolean
  cancelGeneration: () => Promise<void>
  cancelling: boolean
  generation: ArtifactGeneration | null
  generationStatus: ListStatus
  generationOutcome: 'pending' | 'ready' | 'failed' | 'canceled' | null
  generationProgress: string | null
  generationFailure: unknown
  readyLessonPlanId: string | null
  backToForm: () => void
}

export function useLessonPlanGenerate(): LessonPlanGenerateValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { online, pending, trackGeneration, clearGeneration } = useLessonPlans()
  const { notes, status: notesStatus } = useNotes()
  const { spaces, status: spacesStatus } = useSpaces()
  const { sources, status: sourcesStatus } = useLibrary()

  const [scopeKind, setScopeKind] = useState<ArtifactScopeKind>('LIBRARY')
  const [noteId, setNoteId] = useState('')
  const [spaceId, setSpaceId] = useState('')
  const [sourceIds, setSourceIds] = useState<string[]>([])
  const [preferences, setPreferencesState] = useState<LessonPlanPreferencesForm>(DEFAULT_LESSON_PLAN_PREFERENCES)
  const [posted, setPosted] = useState<{ scope: LessonPlanScope; preferences: LessonPlanPreferencesInput } | null>(null)
  const [generating, setGenerating] = useState(false)
  const [resuming, setResuming] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [generateError, setGenerateError] = useState<unknown>(null)

  const scope: ArtifactScopeSelection = useMemo<ArtifactScopeSelection>(() => scopeKind === 'NOTE'
    ? { kind: 'NOTE', noteId }
    : scopeKind === 'SPACE'
      ? { kind: 'SPACE', spaceId }
      : scopeKind === 'SELECTED_SOURCES'
        ? { kind: 'SELECTED_SOURCES', sourceIds }
        : { kind: 'LIBRARY' }, [scopeKind, noteId, spaceId, sourceIds])

  const activePending = pending && pending.mode !== 'REGENERATE' ? pending : null
  const jobId = activePending?.jobId ?? null
  const genQuery = useQuery({
    queryKey: jobId ? artifactGenerationKey(user.id, jobId) : ['artifact-generation', user.id, 'lesson-idle'],
    queryFn: ({ signal }) => lessonPlansApi.generation(jobId ?? '', signal),
    enabled: jobId !== null,
    refetchInterval: (q) => (q.state.data && lessonPlanGenerationOutcome(q.state.data.state) === 'pending' ? ARTIFACT_GENERATION_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const generation = jobId ? genQuery.data ?? null : null
  const outcome = generation ? lessonPlanGenerationOutcome(generation.state) : null
  const readyLessonPlanId = activePending && generation && outcome === 'ready' ? generation.artifactId : null

  useEffect(() => {
    if (!readyLessonPlanId) return
    void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
  }, [readyLessonPlanId, client, user.id])

  const post = useCallback(async (nextScope: LessonPlanScope, nextPrefs: LessonPlanPreferencesInput) => {
    const accepted = await lessonPlansApi.generate(nextScope, nextPrefs, newIdempotencyKey())
    client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, accepted.generation.id), accepted.generation)
    trackGeneration({ jobId: accepted.generation.id, lessonPlanId: accepted.generation.artifactId, mode: 'CREATE' })
  }, [user.id, client, trackGeneration])

  const generate = useCallback(async () => {
    const builtScope = buildArtifactScope(scope)
    if (!builtScope || lessonPlanFormError(preferences) || generating) return
    setGenerating(true)
    setGenerateError(null)
    try {
      const builtPrefs = buildLessonPlanPreferences(preferences)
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

  const resumeGeneration = useCallback(async () => {
    if (!jobId || resuming) return
    setResuming(true)
    setGenerateError(null)
    try {
      const accepted = await lessonPlansApi.resume(jobId, newIdempotencyKey())
      client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, accepted.generation.id), accepted.generation)
      trackGeneration({ jobId: accepted.generation.id, lessonPlanId: accepted.generation.artifactId, mode: 'RESUME' })
    } catch (failure) {
      setGenerateError(failure)
    } finally {
      setResuming(false)
    }
  }, [jobId, resuming, user.id, client, trackGeneration])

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

  const setPreferences = useCallback((patch: Partial<LessonPlanPreferencesForm>) => setPreferencesState((cur) => ({ ...cur, ...patch })), [])
  const toggleSourceId = useCallback((id: string) => setSourceIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(0, 50))), [])
  const toggleActivityKind = useCallback((kind: ActivityKind) => {
    setPreferencesState((cur) => ({
      ...cur,
      activityPreferences: cur.activityPreferences.includes(kind)
        ? cur.activityPreferences.filter((x) => x !== kind)
        : [...cur.activityPreferences, kind],
    }))
  }, [])
  const toggleAssessmentKind = useCallback((kind: AssessmentKind) => {
    setPreferencesState((cur) => ({
      ...cur,
      assessmentKinds: cur.assessmentKinds.includes(kind)
        ? cur.assessmentKinds.filter((x) => x !== kind)
        : [...cur.assessmentKinds, kind],
    }))
  }, [])
  const clearGenerateError = useCallback(() => setGenerateError(null), [])
  const backToForm = useCallback(() => { clearGeneration(); setGenerateError(null) }, [clearGeneration])

  return useMemo<LessonPlanGenerateValue>(() => {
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
      toggleActivityKind,
      toggleAssessmentKind,
      noteOptions: notes.map((n) => ({ id: n.id, title: n.title || 'Untitled note' })),
      spaceOptions: spaces.filter((s) => s.status === 'ACTIVE').map((s) => ({ id: s.id, name: s.name })),
      sourceOptions: sources.filter(isUsableSource),
      optionsStatus: {
        loading: notesStatus.loading || spacesStatus.loading || sourcesStatus.loading,
        error: notesStatus.error ?? spacesStatus.error ?? sourcesStatus.error,
        retry: () => { notesStatus.retry(); spacesStatus.retry(); sourcesStatus.retry() },
      },
      formError: artifactScopeSelectionError(scope) ?? lessonPlanFormError(preferences),
      generate,
      generating,
      generateError,
      clearGenerateError,
      retryGenerate,
      resumeGeneration,
      resuming,
      cancelGeneration,
      cancelling,
      generation,
      generationStatus: { loading: genQuery.isPending, error: genQuery.isError ? genQuery.error : null, retry: () => void genQuery.refetch() },
      generationOutcome: outcome,
      generationProgress: generation && outcome === 'pending' ? generationProgressLine(generation) : null,
      generationFailure: code ? new ApiError(500, code, null, null) : null,
      readyLessonPlanId,
      backToForm,
    }
  }, [online, scopeKind, scope, preferences, setPreferences, toggleActivityKind, toggleAssessmentKind, toggleSourceId, notes, spaces, sources, notesStatus, spacesStatus, sourcesStatus, generate, generating, generateError, clearGenerateError, retryGenerate, resumeGeneration, resuming, cancelGeneration, cancelling, generation, genQuery, outcome, readyLessonPlanId, backToForm])
}

export type LessonPlanDetailValue = {
  online: boolean
  artifact: Artifact | null
  artifactStatus: ListStatus
  versions: ArtifactVersion[]
  selectedVersionId: string | null
  selectVersion: (versionId: string) => void
  lessonPlan: LessonPlanContent | null
  versionStatus: ListStatus
  regenState: 'idle' | 'confirming' | 'working' | 'failed'
  regenTarget: LessonRegenTarget | null
  requestRegen: (target: LessonRegenTarget) => void
  cancelRegen: () => void
  confirmRegen: () => Promise<void>
  regenError: unknown
  regenProgress: string | null
  backToArtifacts: () => void
}

export function useLessonPlanDetail(lessonPlanId: string): LessonPlanDetailValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { openStudy } = useNavigation()
  const { online, pending, trackGeneration, clearGeneration } = useLessonPlans()

  const artifactQuery = useQuery({
    queryKey: artifactKey(user.id, lessonPlanId),
    queryFn: ({ signal }) => artifactsApi.get(lessonPlanId, signal),
    meta: { silentErrors: true },
  })
  const versionsQuery = useQuery({
    queryKey: artifactVersionsKey(user.id, lessonPlanId),
    queryFn: ({ signal }) => artifactsApi.versions(lessonPlanId, signal),
    meta: { silentErrors: true },
  })
  const versions = useMemo(() => versionsQuery.data?.items ?? [], [versionsQuery.data])
  const [pickedVersionId, setPickedVersionId] = useState<string | null>(null)
  const selectedVersionId = selectVersionId(versions, pickedVersionId)
  const versionQuery = useQuery({
    queryKey: selectedVersionId ? artifactVersionKey(user.id, lessonPlanId, selectedVersionId) : ['artifact-version', user.id, 'lesson-idle'],
    queryFn: ({ signal }) => artifactsApi.version(lessonPlanId, selectedVersionId ?? '', signal),
    enabled: selectedVersionId !== null,
    meta: { silentErrors: true },
  })

  const regenMachine = useMachine(lessonRegenMachine, { tag: 'idle', target: null, error: null })
  const regenPending = pending?.mode === 'REGENERATE' && pending.lessonPlanId === lessonPlanId ? pending : null
  const regenQuery = useQuery({
    queryKey: regenPending ? artifactGenerationKey(user.id, regenPending.jobId) : ['artifact-generation', user.id, 'lesson-regen-idle'],
    queryFn: ({ signal }) => lessonPlansApi.generation(regenPending?.jobId ?? '', signal),
    enabled: regenPending !== null,
    refetchInterval: (q) => (q.state.data && lessonPlanGenerationOutcome(q.state.data.state) === 'pending' ? ARTIFACT_GENERATION_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const regenGen = regenPending ? regenQuery.data ?? null : null
  const regenOutcome = regenGen ? lessonPlanGenerationOutcome(regenGen.state) : null

  useEffect(() => {
    if (!regenPending || regenOutcome === 'pending' || regenOutcome === null) return
    if (regenOutcome === 'ready') {
      clearGeneration()
      regenMachine.dispatch({ type: 'SUCCEED' })
      // eslint-disable-next-line react-hooks/set-state-in-effect -- show newly published version
      setPickedVersionId(null)
      void client.invalidateQueries({ queryKey: artifactKey(user.id, lessonPlanId) })
      void client.invalidateQueries({ queryKey: artifactVersionsKey(user.id, lessonPlanId) })
    } else {
      clearGeneration()
      const code = regenGen ? generationFailureCode(regenGen) : null
      regenMachine.dispatch({ type: 'FAIL', error: code ? new ApiError(500, code, null, null) : null })
    }
  }, [regenPending, regenOutcome, regenGen, clearGeneration, regenMachine.dispatch, client, user.id, lessonPlanId])

  const requestRegen = useCallback((target: LessonRegenTarget) => regenMachine.dispatch({ type: 'REQUEST', target }), [regenMachine.dispatch])
  const cancelRegen = useCallback(() => regenMachine.dispatch({ type: 'CANCEL' }), [regenMachine.dispatch])
  const confirmRegen = useCallback(async () => {
    if (!selectedVersionId || regenMachine.state.tag !== 'confirming') return
    const target = regenMachine.state.target
    const run = regenMachine.beginEpoch()
    regenMachine.dispatch({ type: 'CONFIRM' })
    try {
      const accepted = await lessonPlansApi.regenerate(
        lessonPlanId,
        { baseVersionId: selectedVersionId, lessonId: target.lessonId, ...(target.activityId ? { activityId: target.activityId } : {}) },
        newIdempotencyKey(),
      )
      if (!run.isCurrent()) return
      client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, accepted.generation.id), accepted.generation)
      trackGeneration({ jobId: accepted.generation.id, lessonPlanId, mode: 'REGENERATE' })
    } catch (failure) {
      if (!run.isCurrent()) return
      regenMachine.dispatch({ type: 'FAIL', error: failure })
    }
  }, [selectedVersionId, regenMachine, lessonPlanId, user.id, client, trackGeneration])

  const backToArtifacts = useCallback(() => openStudy(artifactSpaceId(artifactQuery.data, null)), [openStudy, artifactQuery.data])

  return useMemo<LessonPlanDetailValue>(() => ({
    online,
    artifact: artifactQuery.data ?? null,
    artifactStatus: { loading: artifactQuery.isPending, error: artifactQuery.isError ? artifactQuery.error : null, retry: () => void artifactQuery.refetch() },
    versions,
    selectedVersionId,
    selectVersion: setPickedVersionId,
    lessonPlan: versionQuery.data?.lessonPlan ?? null,
    versionStatus: { loading: versionQuery.isPending, error: versionQuery.isError ? versionQuery.error : null, retry: () => void versionQuery.refetch() },
    regenState: regenMachine.state.tag,
    regenTarget: regenMachine.state.target,
    requestRegen,
    cancelRegen,
    confirmRegen,
    regenError: regenMachine.state.error ?? (regenQuery.isError ? regenQuery.error : null),
    regenProgress: regenPending && regenGen && regenOutcome === 'pending' ? generationProgressLine(regenGen) : null,
    backToArtifacts,
  }), [online, artifactQuery, versions, selectedVersionId, versionQuery, regenMachine.state, requestRegen, cancelRegen, confirmRegen, regenQuery, regenPending, regenGen, regenOutcome, backToArtifacts])
}
