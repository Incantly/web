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
  DEFAULT_GUIDE_PREFERENCES,
  GUIDE_SECTION_REGEN_MAX,
  buildGuidePreferences,
  guideGenerationOutcome,
  moveOutlineTopic,
  outlineRevisionMachine,
  setOutlineTopicDepth,
  toggleOutlineTopic,
  type GuidePreferencesForm,
} from '@/components/product/workspace/studyGuideModel'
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
  studyGuidesApi,
  studyGuidesKeys,
  type GuideContent,
  type GuideDetail,
  type GuideKind,
  type GuideOutline,
  type GuidePreferencesInput,
  type GuideTopicSelection,
} from '@/lib/api/studyGuides'
import { confirmActionMachine, useMachine } from '@/lib/state-machine'

export type PendingStudyGuideGeneration = { jobId: string; guideId: string; mode: 'CREATE' | 'REGENERATE' | 'RESUME' }

export type StudyGuidesValue = {
  online: boolean
  pending: PendingStudyGuideGeneration | null
  trackGeneration: (next: PendingStudyGuideGeneration) => void
  clearGeneration: () => void
}

export const StudyGuidesContext = createFeatureContext<StudyGuidesValue>('StudyGuides')

export function useStudyGuidesState(): StudyGuidesValue {
  const online = useOnlineStatus()
  const [pending, setPending] = useState<PendingStudyGuideGeneration | null>(null)
  const trackGeneration = useCallback((next: PendingStudyGuideGeneration) => setPending(next), [])
  const clearGeneration = useCallback(() => setPending(null), [])
  return useMemo(() => ({ online, pending, trackGeneration, clearGeneration }), [online, pending, trackGeneration, clearGeneration])
}

export function useStudyGuides(): StudyGuidesValue {
  return useFeatureContext(StudyGuidesContext)
}

export type StudyGuideGenerateValue = {
  online: boolean
  scopeKind: ArtifactScopeKind
  setScopeKind: (kind: ArtifactScopeKind) => void
  scope: ArtifactScopeSelection
  setNoteId: (id: string) => void
  setSpaceId: (id: string) => void
  toggleSourceId: (id: string) => void
  preferences: GuidePreferencesForm
  setPreferences: (patch: Partial<GuidePreferencesForm>) => void
  toggleCustomSection: (kind: GuideKind) => void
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
  resumeGeneration: () => Promise<void>
  resuming: boolean
  cancelGeneration: () => Promise<void>
  cancelling: boolean
  generation: ArtifactGeneration | null
  generationStatus: ListStatus
  generationOutcome: 'pending' | 'awaiting_outline' | 'ready' | 'failed' | 'canceled' | null
  generationProgress: string | null
  generationFailure: unknown
  outline: GuideOutline | null
  outlineStatus: ListStatus
  outlineTopics: GuideTopicSelection[]
  toggleTopic: (topicId: string, defaultDepth: GuideDetail) => void
  moveTopic: (index: number, direction: -1 | 1) => void
  setTopicDepth: (topicId: string, depth: GuideDetail) => void
  submitOutline: (approve: boolean) => Promise<void>
  outlineRevisionState: 'idle' | 'saving' | 'approved' | 'conflict' | 'error'
  outlineRevisionError: unknown
  readyGuideId: string | null
  backToForm: () => void
}

export function useStudyGuideGenerate(): StudyGuideGenerateValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { online, pending, trackGeneration, clearGeneration } = useStudyGuides()
  const { notes, status: notesStatus } = useNotes()
  const { spaces, status: spacesStatus } = useSpaces()
  const { sources, status: sourcesStatus } = useLibrary()

  const [scopeKind, setScopeKind] = useState<ArtifactScopeKind>('LIBRARY')
  const [noteId, setNoteId] = useState('')
  const [spaceId, setSpaceId] = useState('')
  const [sourceIds, setSourceIds] = useState<string[]>([])
  const [preferences, setPreferencesState] = useState<GuidePreferencesForm>(DEFAULT_GUIDE_PREFERENCES)
  const [posted, setPosted] = useState<{ scope: GenerationScope; preferences: GuidePreferencesInput } | null>(null)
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
    queryKey: jobId ? artifactGenerationKey(user.id, jobId) : ['artifact-generation', user.id, 'guide-idle'],
    queryFn: ({ signal }) => studyGuidesApi.generation(jobId ?? '', signal),
    enabled: jobId !== null,
    refetchInterval: (q) => (q.state.data && guideGenerationOutcome(q.state.data.state) === 'pending' ? ARTIFACT_GENERATION_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const generation = jobId ? genQuery.data ?? null : null
  const outcome = generation ? guideGenerationOutcome(generation.state) : null
  const readyGuideId = activePending && generation && outcome === 'ready' ? generation.artifactId : null

  useEffect(() => {
    if (!readyGuideId) return
    void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
  }, [readyGuideId, client, user.id])

  const outlineQuery = useQuery({
    queryKey: jobId ? studyGuidesKeys.outline(user.id, jobId) : ['study-guide-outline', user.id, 'idle'],
    queryFn: ({ signal }) => studyGuidesApi.outline(jobId ?? '', signal),
    enabled: jobId !== null && (outcome === 'awaiting_outline' || outcome === 'pending' || outcome === 'failed'),
    meta: { silentErrors: true },
  })
  const outline = outlineQuery.data ?? null

  const [outlineDraftKey, setOutlineDraftKey] = useState<string | null>(null)
  const [outlineTopics, setOutlineTopics] = useState<GuideTopicSelection[]>([])
  const currentOutlineKey = outline ? `${outline.generationId}:${outline.stateVersion}` : null
  if (outline && currentOutlineKey !== outlineDraftKey) {
    setOutlineDraftKey(currentOutlineKey)
    setOutlineTopics(outline.outline.map((t) => ({ id: t.id, depth: t.depth })))
  }

  const revisionMachine = useMachine(outlineRevisionMachine, { tag: 'idle', error: null })

  const post = useCallback(async (nextScope: GenerationScope, nextPrefs: GuidePreferencesInput) => {
    const accepted = await studyGuidesApi.generate(nextScope, nextPrefs, newIdempotencyKey())
    client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, accepted.generation.id), accepted.generation)
    trackGeneration({ jobId: accepted.generation.id, guideId: accepted.generation.artifactId, mode: 'CREATE' })
  }, [user.id, client, trackGeneration])

  const generate = useCallback(async () => {
    const builtScope = buildArtifactScope(scope)
    if (!builtScope || generating) return
    setGenerating(true)
    setGenerateError(null)
    try {
      const builtPrefs = buildGuidePreferences(preferences)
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
      const accepted = await studyGuidesApi.resume(jobId, newIdempotencyKey())
      client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, accepted.generation.id), accepted.generation)
      trackGeneration({ jobId: accepted.generation.id, guideId: accepted.generation.artifactId, mode: 'RESUME' })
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

  const submitOutline = useCallback(async (approve: boolean) => {
    if (!jobId || !outline || outlineTopics.length === 0 || revisionMachine.state.tag === 'saving') return
    const run = revisionMachine.beginEpoch()
    revisionMachine.dispatch({ type: 'SUBMIT', approve })
    try {
      const updated = await studyGuidesApi.reviseOutline(
        jobId,
        { expectedStateVersion: outline.stateVersion, topics: outlineTopics, approve },
        newIdempotencyKey(),
      )
      if (!run.isCurrent()) return
      client.setQueryData(studyGuidesKeys.outline(user.id, jobId), updated)
      if (approve) {
        revisionMachine.dispatch({ type: 'APPROVED' })
        void client.invalidateQueries({ queryKey: artifactGenerationKey(user.id, jobId) })
      } else {
        revisionMachine.dispatch({ type: 'SAVED' })
      }
    } catch (failure) {
      if (!run.isCurrent()) return
      if (isApiError(failure, 'STUDY_GUIDE_OUTLINE_CHANGED')) {
        void client.invalidateQueries({ queryKey: studyGuidesKeys.outline(user.id, jobId) })
        revisionMachine.dispatch({ type: 'CONFLICT', error: failure })
      } else {
        revisionMachine.dispatch({ type: 'FAIL', error: failure })
      }
    }
  }, [jobId, outline, outlineTopics, revisionMachine, client, user.id])

  const setPreferences = useCallback((patch: Partial<GuidePreferencesForm>) => setPreferencesState((cur) => ({ ...cur, ...patch })), [])
  const toggleSourceId = useCallback((id: string) => setSourceIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(0, 50))), [])
  const toggleCustomSection = useCallback((kind: GuideKind) => {
    if (kind === 'OBJECTIVES' || kind === 'EXPLANATIONS') return
    setPreferencesState((cur) => ({
      ...cur,
      customSections: cur.customSections.includes(kind)
        ? cur.customSections.filter((x) => x !== kind)
        : [...cur.customSections, kind].slice(0, 8),
    }))
  }, [])
  const toggleTopic = useCallback((topicId: string, defaultDepth: GuideDetail) => {
    setOutlineTopics((cur) => toggleOutlineTopic(cur, topicId, defaultDepth))
  }, [])
  const moveTopic = useCallback((index: number, direction: -1 | 1) => {
    setOutlineTopics((cur) => moveOutlineTopic(cur, index, direction))
  }, [])
  const setTopicDepth = useCallback((topicId: string, depth: GuideDetail) => {
    setOutlineTopics((cur) => setOutlineTopicDepth(cur, topicId, depth))
  }, [])
  const clearGenerateError = useCallback(() => setGenerateError(null), [])
  const backToForm = useCallback(() => { clearGeneration(); revisionMachine.dispatch({ type: 'RESET' }); setGenerateError(null) }, [clearGeneration, revisionMachine.dispatch])

  return useMemo<StudyGuideGenerateValue>(() => {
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
      toggleCustomSection,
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
      resumeGeneration,
      resuming,
      cancelGeneration,
      cancelling,
      generation,
      generationStatus: { loading: genQuery.isPending, error: genQuery.isError ? genQuery.error : null, retry: () => void genQuery.refetch() },
      generationOutcome: outcome,
      generationProgress: generation && outcome === 'pending' ? generationProgressLine(generation) : null,
      generationFailure: code ? new ApiError(500, code, null, null) : null,
      outline,
      outlineStatus: { loading: outlineQuery.isPending, error: outlineQuery.isError ? outlineQuery.error : null, retry: () => void outlineQuery.refetch() },
      outlineTopics,
      toggleTopic,
      moveTopic,
      setTopicDepth,
      submitOutline,
      outlineRevisionState: revisionMachine.state.tag,
      outlineRevisionError: revisionMachine.state.error,
      readyGuideId,
      backToForm,
    }
  }, [online, scopeKind, scope, preferences, setPreferences, toggleCustomSection, toggleSourceId, notes, spaces, sources, notesStatus, spacesStatus, sourcesStatus, generate, generating, generateError, clearGenerateError, retryGenerate, resumeGeneration, resuming, cancelGeneration, cancelling, generation, genQuery, outcome, outline, outlineQuery, outlineTopics, toggleTopic, moveTopic, setTopicDepth, submitOutline, revisionMachine.state, readyGuideId, backToForm])
}

export type StudyGuideDetailValue = {
  online: boolean
  artifact: Artifact | null
  artifactStatus: ListStatus
  versions: ArtifactVersion[]
  selectedVersionId: string | null
  selectVersion: (versionId: string) => void
  guide: GuideContent | null
  versionStatus: ListStatus
  pickedSectionIds: readonly string[]
  toggleSectionId: (sectionId: string) => void
  regenState: 'idle' | 'confirming' | 'working' | 'failed'
  requestRegen: () => void
  cancelRegen: () => void
  confirmRegen: () => Promise<void>
  regenError: unknown
  regenProgress: string | null
  backToArtifacts: () => void
}

export function useStudyGuideDetail(guideId: string): StudyGuideDetailValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { openStudy } = useNavigation()
  const { online, pending, trackGeneration, clearGeneration } = useStudyGuides()

  const artifactQuery = useQuery({
    queryKey: artifactKey(user.id, guideId),
    queryFn: ({ signal }) => artifactsApi.get(guideId, signal),
    meta: { silentErrors: true },
  })
  const versionsQuery = useQuery({
    queryKey: artifactVersionsKey(user.id, guideId),
    queryFn: ({ signal }) => artifactsApi.versions(guideId, signal),
    meta: { silentErrors: true },
  })
  const versions = useMemo(() => versionsQuery.data?.items ?? [], [versionsQuery.data])
  const [pickedVersionId, setPickedVersionId] = useState<string | null>(null)
  const selectedVersionId = selectVersionId(versions, pickedVersionId)
  const versionQuery = useQuery({
    queryKey: selectedVersionId ? artifactVersionKey(user.id, guideId, selectedVersionId) : ['artifact-version', user.id, 'guide-idle'],
    queryFn: ({ signal }) => artifactsApi.version(guideId, selectedVersionId ?? '', signal),
    enabled: selectedVersionId !== null,
    meta: { silentErrors: true },
  })

  const [pickedSectionIds, setPickedSectionIds] = useState<readonly string[]>([])
  const regenMachine = useMachine(confirmActionMachine, { tag: 'idle', error: null })
  const regenPending = pending?.mode === 'REGENERATE' && pending.guideId === guideId ? pending : null
  const regenQuery = useQuery({
    queryKey: regenPending ? artifactGenerationKey(user.id, regenPending.jobId) : ['artifact-generation', user.id, 'guide-regen-idle'],
    queryFn: ({ signal }) => studyGuidesApi.generation(regenPending?.jobId ?? '', signal),
    enabled: regenPending !== null,
    refetchInterval: (q) => (q.state.data && guideGenerationOutcome(q.state.data.state) === 'pending' ? ARTIFACT_GENERATION_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const regenGen = regenPending ? regenQuery.data ?? null : null
  const regenOutcome = regenGen ? guideGenerationOutcome(regenGen.state) : null

  useEffect(() => {
    if (!regenPending || regenOutcome === 'pending' || regenOutcome === null) return
    if (regenOutcome === 'ready') {
      clearGeneration()
      regenMachine.dispatch({ type: 'SUCCEED' })
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear selection on publish
      setPickedSectionIds([])
      setPickedVersionId(null)
      void client.invalidateQueries({ queryKey: artifactKey(user.id, guideId) })
      void client.invalidateQueries({ queryKey: artifactVersionsKey(user.id, guideId) })
    } else {
      clearGeneration()
      const code = regenGen ? generationFailureCode(regenGen) : null
      regenMachine.dispatch({ type: 'FAIL', error: code ? new ApiError(500, code, null, null) : null })
    }
  }, [regenPending, regenOutcome, regenGen, clearGeneration, regenMachine.dispatch, client, user.id, guideId])

  const toggleSectionId = useCallback((sectionId: string) => {
    setPickedSectionIds((cur) => (cur.includes(sectionId) ? cur.filter((x) => x !== sectionId) : [...cur, sectionId].slice(0, GUIDE_SECTION_REGEN_MAX)))
  }, [])
  const requestRegen = useCallback(() => regenMachine.dispatch({ type: 'REQUEST' }), [regenMachine.dispatch])
  const cancelRegen = useCallback(() => regenMachine.dispatch({ type: 'CANCEL' }), [regenMachine.dispatch])
  const confirmRegen = useCallback(async () => {
    if (pickedSectionIds.length === 0 || regenMachine.state.tag === 'working') return
    const run = regenMachine.beginEpoch()
    regenMachine.dispatch({ type: 'CONFIRM' })
    try {
      const accepted = await studyGuidesApi.regenerate(guideId, [...pickedSectionIds], newIdempotencyKey())
      if (!run.isCurrent()) return
      client.setQueryData<ArtifactGeneration>(artifactGenerationKey(user.id, accepted.generation.id), accepted.generation)
      trackGeneration({ jobId: accepted.generation.id, guideId, mode: 'REGENERATE' })
    } catch (failure) {
      if (!run.isCurrent()) return
      regenMachine.dispatch({ type: 'FAIL', error: failure })
    }
  }, [pickedSectionIds, regenMachine, guideId, user.id, client, trackGeneration])

  const backToArtifacts = useCallback(() => openStudy(artifactSpaceId(artifactQuery.data, null)), [openStudy, artifactQuery.data])

  return useMemo<StudyGuideDetailValue>(() => ({
    online,
    artifact: artifactQuery.data ?? null,
    artifactStatus: { loading: artifactQuery.isPending, error: artifactQuery.isError ? artifactQuery.error : null, retry: () => void artifactQuery.refetch() },
    versions,
    selectedVersionId,
    selectVersion: setPickedVersionId,
    guide: versionQuery.data?.guide ?? null,
    versionStatus: { loading: versionQuery.isPending, error: versionQuery.isError ? versionQuery.error : null, retry: () => void versionQuery.refetch() },
    pickedSectionIds,
    toggleSectionId,
    regenState: regenMachine.state.tag,
    requestRegen,
    cancelRegen,
    confirmRegen,
    regenError: regenMachine.state.error ?? (regenQuery.isError ? regenQuery.error : null),
    regenProgress: regenPending && regenGen && regenOutcome === 'pending' ? generationProgressLine(regenGen) : null,
    backToArtifacts,
  }), [online, artifactQuery, versions, selectedVersionId, versionQuery, pickedSectionIds, toggleSectionId, regenMachine.state, requestRegen, cancelRegen, confirmRegen, regenQuery, regenPending, regenGen, regenOutcome, backToArtifacts])
}
