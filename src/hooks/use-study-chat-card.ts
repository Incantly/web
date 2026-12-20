'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useCurrentUser } from '@/components/product/SessionGate'
import {
  answerControl,
  artifactSpaceId,
  clarificationReady,
  deckCountLabel,
  roadmapSteps,
  saveToOptions,
  studyCardPolls,
  studyCardStatus,
  studyCardStatusLabel,
  type CreatedArtifact,
  type StudyArtifactType,
  type StudyCardStatus,
} from '@/components/product/assistant/studyCardModel'
import { ARTIFACT_GENERATION_POLL_MS, artifactOpenView } from '@/components/product/workspace/artifactModel'
import { artifactGenerationKey, artifactKey, artifactVersionKey } from '@/hooks/use-artifacts'
import { useNavigation } from '@/hooks/use-navigation'
import { useRoadmapClarification } from '@/hooks/use-roadmaps'
import { useSpaces } from '@/hooks/use-spaces'
import { artifactsApi, type ArtifactClarificationQuestion } from '@/lib/api/artifacts'
import { isApiError } from '@/lib/api/errors'
import { roadmapsApi } from '@/lib/api/roadmaps'

export type StudyChatCardValue = {
  type: StudyArtifactType
  title: string
  status: StudyCardStatus
  statusLabel: string
  /** The roadmap's questions while it waits on the learner, each with how it is answered. */
  questions: (ArtifactClarificationQuestion & { control: 'chips' | 'select' | 'text' | 'hours' })[]
  answers: Record<string, string>
  setAnswer: (questionId: string, answer: string) => void
  canSubmitAnswers: boolean
  submitAnswers: () => Promise<void>
  answering: boolean
  answerError: unknown
  /** A ready roadmap's first milestones, and how many more it has. */
  steps: { id: string; title: string; detail: string | null }[]
  moreSteps: number
  /** "12 cards" once a deck is ready. */
  countLabel: string | null
  open: () => void
  /** The "Save to" Select: its value ('' = no Space) and choices. */
  spaceValue: string
  spaceOptions: { value: string; label: string }[]
  moveTo: (value: string) => Promise<void>
  moving: boolean
  moveError: unknown
}

/**
 * One roadmap or flashcard card in the chat thread, for an artifact the assistant started
 * (ARTIFACT_CREATED). Reads the artifact (polled while it is being made), its clarification
 * questions while it waits on them (answered through the roadmap page's own hook), its steps once
 * ready, and moves it between Spaces with `PATCH /v1/artifacts/{id}`. No provider: each card owns its state.
 */
export function useStudyChatCard(created: CreatedArtifact): StudyChatCardValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { navigate } = useNavigation()
  const { spaces } = useSpaces()
  const id = created.artifactId

  const artifactQuery = useQuery({
    queryKey: artifactKey(user.id, id),
    queryFn: ({ signal }) => artifactsApi.get(id, signal),
    refetchInterval: (query) => (query.state.data && studyCardPolls(studyCardStatus(query.state.data)) ? ARTIFACT_GENERATION_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const artifact = artifactQuery.data ?? null
  const status = studyCardStatus(artifact, isApiError(artifactQuery.error, 'ARTIFACT_NOT_FOUND'))

  // The questions live on the generation, read only while it waits on them.
  const jobId = status === 'needs_answers' ? artifact?.latestGeneration?.id ?? null : null
  const generationQuery = useQuery({
    queryKey: jobId ? artifactGenerationKey(user.id, jobId) : ['artifact-generation', user.id, 'chat-card-idle'],
    queryFn: ({ signal }) => roadmapsApi.generation(jobId ?? '', signal),
    enabled: jobId !== null,
    meta: { silentErrors: true },
  })
  const generation = jobId ? generationQuery.data ?? null : null
  const clarification = useRoadmapClarification(jobId, generation)
  const { submit } = clarification
  const submitAnswers = useCallback(async () => {
    // Answered: the artifact is being made again, so read it (and poll) from here.
    if (await submit()) void client.invalidateQueries({ queryKey: artifactKey(user.id, id) })
  }, [submit, client, user.id, id])

  const versionId = status === 'ready' && created.artifactType === 'ROADMAP' ? artifact?.currentVersion?.id ?? null : null
  const versionQuery = useQuery({
    queryKey: versionId ? artifactVersionKey(user.id, id, versionId) : ['artifact-version', user.id, 'chat-card-idle'],
    queryFn: ({ signal }) => artifactsApi.version(id, versionId ?? '', signal),
    enabled: versionId !== null,
    meta: { silentErrors: true },
  })
  const roadmap = versionId ? versionQuery.data?.roadmap ?? null : null

  // A finished artifact shows up in the Space's Study list without a reload.
  const ready = status === 'ready'
  useEffect(() => {
    if (ready) void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
  }, [ready, client, user.id])

  const [moving, setMoving] = useState(false)
  const [moveError, setMoveError] = useState<unknown>(null)
  const moveTo = useCallback(async (value: string) => {
    setMoving(true)
    setMoveError(null)
    try {
      const updated = await artifactsApi.update(id, { spaceId: value || null })
      client.setQueryData(artifactKey(user.id, id), updated)
      void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
    } catch (failure) {
      setMoveError(failure)
    } finally {
      setMoving(false)
    }
  }, [id, client, user.id])

  const open = useCallback(() => navigate(artifactOpenView({ id, type: created.artifactType })), [navigate, id, created.artifactType])

  return useMemo<StudyChatCardValue>(() => {
    const questions = (generation?.clarification?.questions ?? []).map((question) => ({ ...question, control: answerControl(question) }))
    const spaceValue = artifactSpaceId(artifact, created.spaceId) ?? ''
    const { steps, more } = roadmap ? roadmapSteps(roadmap) : { steps: [], more: 0 }
    return {
      type: created.artifactType,
      title: artifact?.title || created.title,
      status,
      statusLabel: studyCardStatusLabel(status, created.artifactType),
      questions,
      answers: clarification.answers,
      setAnswer: clarification.setAnswer,
      canSubmitAnswers: clarificationReady(questions, clarification.answers) && clarification.state !== 'submitting',
      submitAnswers,
      answering: clarification.state === 'submitting',
      answerError: clarification.error,
      steps,
      moreSteps: more,
      countLabel: created.artifactType === 'FLASHCARD_DECK' && status === 'ready' ? deckCountLabel(artifact) : null,
      open,
      spaceValue,
      spaceOptions: saveToOptions(spaces, spaceValue || null),
      moveTo,
      moving,
      moveError,
    }
  }, [generation, artifact, created, roadmap, status, clarification, submitAnswers, open, spaces, moveTo, moving, moveError])
}
