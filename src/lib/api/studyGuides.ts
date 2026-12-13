import { apiFetch } from './client'
import type { ArtifactGeneration, GenerationAccepted, GenerationScope } from './artifacts'
import type { ResultCitationDto } from './quiz'

export type GuideTemplate =
  | 'EXAM_PREPARATION'
  | 'TOPIC_MASTERY'
  | 'QUICK_REVISION'
  | 'LECTURE_COMPANION'
  | 'RESEARCH_SYNTHESIS'
  | 'CUSTOM'

export type GuideDetail = 'QUICK' | 'STANDARD' | 'DETAILED' | 'COMPREHENSIVE'
export type GuideDifficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'

export type GuideKind =
  | 'OBJECTIVES'
  | 'EXPLANATIONS'
  | 'KEY_TERMS'
  | 'EXAMPLES'
  | 'MISCONCEPTIONS'
  | 'PRACTICE'
  | 'MEMORY_AIDS'
  | 'COMPARISON'
  | 'LIMITATIONS'
  | 'PROCEDURES'
  | 'PREREQUISITES'
  | 'FURTHER_STUDY'
  | 'REVISION_CHECKLIST'
  | 'METHODS'

export type GuidePreferencesInput = {
  purpose?: string
  title?: string
  topic?: string
  language?: string
  template?: GuideTemplate
  detail?: GuideDetail
  difficulty?: GuideDifficulty
  customSections?: GuideKind[]
}

export type GuideTopicSelection = {
  id: string
  depth: GuideDetail
}

export type GuideTopic = GuideTopicSelection & {
  title: string
  sourceId?: string
  noteId?: string
  headingPath?: string[]
  pageFrom?: number
  pageTo?: number
}

export type GuideSectionState = {
  id: string
  state: string
  failureCode: string | null
}

export type GuideOutline = {
  generationId: string
  state: string
  stateVersion: number
  deadlineAt: string
  outline: GuideTopic[]
  catalog: GuideTopic[]
  warnings: string[]
  sectionStates: GuideSectionState[]
  estimate: {
    readingMinutes: { min: number; max: number }
    costClass: 'LOW' | 'MEDIUM' | 'HIGH'
    generationTimeClass: 'SHORT' | 'LONGER'
  }
}

export type GuideBlock = {
  kind: GuideKind
  text: string
  evidence: string[]
}

export type GuideSection = {
  id: string
  title: string
  depth: GuideDetail
  fingerprint: string
  blocks: GuideBlock[]
  omitted: GuideKind[]
}

export type GuideContent = {
  schemaVersion: string
  policyVersion: string
  templateVersion: string
  detailVersion: string
  title: string
  preferences: GuidePreferencesInput
  overview: { text: string; evidence: string[] }[]
  sections: GuideSection[]
  citations: Record<string, ResultCitationDto>
  coverage: { sourceIds: string[]; noteIds: string[]; warnings: string[] }
}

const id = (value: string) => encodeURIComponent(value)

export const studyGuidesKeys = {
  outline: (userId: string, jobId: string) => ['study-guide-outline', userId, jobId] as const,
}

export const studyGuidesApi = {
  /** Starts generating a study guide (`POST /v1/study-guides/generations`). */
  async generate(scope: GenerationScope, preferences: GuidePreferencesInput | undefined, idempotencyKey: string): Promise<GenerationAccepted> {
    const body = preferences ? { scope, preferences } : { scope }
    return (await apiFetch<GenerationAccepted>('/v1/study-guides/generations', { method: 'POST', body, idempotencyKey })).data
  },
  /** Reads the discovered outline and section states (`GET /v1/study-guides/generations/:id/outline`). */
  async outline(jobId: string, signal?: AbortSignal): Promise<GuideOutline> {
    return (await apiFetch<GuideOutline>(`/v1/study-guides/generations/${id(jobId)}/outline`, { signal })).data
  },
  /** Revises or approves the outline (`POST /v1/study-guides/generations/:id/outline`) using CAS `expectedStateVersion`. */
  async reviseOutline(
    jobId: string,
    body: { expectedStateVersion: number; topics: GuideTopicSelection[]; approve: boolean },
    idempotencyKey: string,
  ): Promise<GuideOutline> {
    return (await apiFetch<GuideOutline>(`/v1/study-guides/generations/${id(jobId)}/outline`, { method: 'POST', body, idempotencyKey })).data
  },
  /** Resumes failed study guide sections into a new generation (`POST /v1/study-guides/generations/:id/resume`). */
  async resume(jobId: string, idempotencyKey: string): Promise<GenerationAccepted> {
    return (await apiFetch<GenerationAccepted>(`/v1/study-guides/generations/${id(jobId)}/resume`, { method: 'POST', idempotencyKey })).data
  },
  /** Regenerates 1–8 selected sections from the current version (`POST /v1/study-guides/:id/regenerations`). */
  async regenerate(guideId: string, sectionIds: string[], idempotencyKey: string): Promise<GenerationAccepted> {
    return (await apiFetch<GenerationAccepted>(`/v1/study-guides/${id(guideId)}/regenerations`, { method: 'POST', body: { sectionIds }, idempotencyKey })).data
  },
  /** Reads generation status via shared `/v1/artifact-jobs/:id`. */
  async generation(jobId: string, signal?: AbortSignal): Promise<ArtifactGeneration> {
    return (await apiFetch<ArtifactGeneration>(`/v1/artifact-jobs/${id(jobId)}`, { signal })).data
  },
}
