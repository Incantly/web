import { apiFetch } from './client'
import type { ArtifactGeneration, GenerationAccepted, GenerationScope } from './artifacts'
import type { ResultCitationDto } from './quiz'

export type LearnerLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'

export type ActivityKind =
  | 'LECTURE'
  | 'READING'
  | 'DISCUSSION'
  | 'EXERCISE'
  | 'GROUP_WORK'
  | 'DEMONSTRATION'
  | 'PROJECT'
  | 'REFLECTION'
  | 'QUIZ'

export type AssessmentKind = 'QUIZ' | 'EXERCISE' | 'PROJECT' | 'DISCUSSION' | 'SELF_CHECK'

export type LessonPlanScope =
  | GenerationScope
  | { kind: 'SELECTION'; noteId: string; nodeIds: string[] }

export type LessonPlanPreferencesInput = {
  title?: string | null
  language?: string
  learnerLevel?: LearnerLevel
  objectives: string[]
  totalMinutes?: number
  lessonCount?: number
  lessonsPerWeek?: number
  activityPreferences?: ActivityKind[]
  accessibilityNeeds?: string[]
  assessment?: {
    perLesson?: boolean
    kinds?: AssessmentKind[]
  }
}

export type LessonActivity = {
  id: string
  kind: ActivityKind
  title: string
  description: string
  minutes: number
  evidenceIds: string[]
}

export type LessonPractice = {
  id: string
  prompt: string
  evidenceIds: string[]
}

export type LessonAssessment = {
  kind: AssessmentKind
  prompt: string
  objectiveIds: string[]
  evidenceIds: string[]
}

export type LessonItem = {
  schemaVersion: string
  id: string
  title: string
  objectiveIds: string[]
  evidenceIds: string[]
  instruction: string
  activities: LessonActivity[]
  practice: LessonPractice[]
  assessment: LessonAssessment | null
  estimatedMinutes: number
  completionCriteria: string[]
  homework: string | null
  review: string | null
  adaptationNotes: string[]
  prerequisiteLessonIds: string[]
  targetMinutes: number
}

export type LessonPlanContent = {
  schemaVersion: string
  policyVersion: string
  title: string
  preferences: LessonPlanPreferencesInput
  objectives: { id: string; text: string }[]
  prerequisites: string[]
  lessons: LessonItem[]
  totalMinutes: number
  limitations: { objectiveId: string; reason: string }[]
  coverage: { objectiveId: string; lessonIds: string[]; assessmentLessonIds: string[]; limitation: string | null }[]
  citations: Record<string, ResultCitationDto>
}

const id = (value: string) => encodeURIComponent(value)

export const lessonPlansApi = {
  /** Starts generating a lesson plan (`POST /v1/lesson-plans/generations`). */
  async generate(scope: LessonPlanScope, preferences: LessonPlanPreferencesInput, idempotencyKey: string): Promise<GenerationAccepted> {
    return (await apiFetch<GenerationAccepted>('/v1/lesson-plans/generations', { method: 'POST', body: { scope, preferences }, idempotencyKey })).data
  },
  /** Resumes a failed lesson plan generation (`POST /v1/lesson-plans/generations/:id/resume`). */
  async resume(jobId: string, idempotencyKey: string): Promise<GenerationAccepted> {
    return (await apiFetch<GenerationAccepted>(`/v1/lesson-plans/generations/${id(jobId)}/resume`, { method: 'POST', idempotencyKey })).data
  },
  /** Replaces one lesson or activity from the current version (`POST /v1/lesson-plans/:id/regenerations`). */
  async regenerate(
    lessonPlanId: string,
    body: { baseVersionId: string; lessonId: string; activityId?: string },
    idempotencyKey: string,
  ): Promise<GenerationAccepted> {
    return (await apiFetch<GenerationAccepted>(`/v1/lesson-plans/${id(lessonPlanId)}/regenerations`, { method: 'POST', body, idempotencyKey })).data
  },
  /** Reads generation status via shared `/v1/artifact-jobs/:id`. */
  async generation(jobId: string, signal?: AbortSignal): Promise<ArtifactGeneration> {
    return (await apiFetch<ArtifactGeneration>(`/v1/artifact-jobs/${id(jobId)}`, { signal })).data
  },
}
