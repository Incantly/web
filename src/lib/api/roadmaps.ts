import { apiFetch } from './client'
import type { ArtifactGeneration, GenerationAccepted, GenerationScope } from './artifacts'
import type { ResultCitationDto } from './quiz'

export type RoadmapLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'
export type MilestoneStatus = 'NOT_STARTED' | 'DONE'

export type RoadmapPreferencesInput = {
  title?: string | null
  goal?: string
  startingLevel?: RoadmapLevel
  hoursPerWeek?: number
  deadline?: string | null
  desiredOutcome?: string | null
  language?: string
}

export type RoadmapMilestoneProgress = {
  milestoneId: string
  status: MilestoneStatus
  completedAt: string | null
  reopenedAt: string | null
  stateVersion: number
}

export type RoadmapProgressReceipt = RoadmapMilestoneProgress & {
  versionId: string
}

export type RoadmapConcept = {
  id: string
  title: string
  summary: string
  evidenceIds: string[]
}

export type RoadmapEdge = {
  prerequisiteId: string
  dependentId: string
}

export type RoadmapMilestone = {
  id: string
  title: string
  conceptIds: string[]
  effortHours: number
  checkpoints: string[]
  completionEvidence: string
  evidenceIds: string[]
  schedule: { startDate: string; dueDate: string } | null
}

export type RoadmapContent = {
  schemaVersion: string
  policyVersion: string
  preferences: {
    title: string | null
    language: string
    goal: string
    startingLevel: RoadmapLevel
    hoursPerWeek: number
    deadline: string | null
    desiredOutcome: string | null
  }
  defaulted: string[]
  goal: string
  assumptions: string[]
  concepts: RoadmapConcept[]
  edges: RoadmapEdge[]
  milestones: RoadmapMilestone[]
  successCriteria: string[]
  timeline: { startDate: string; endDate: string; totalHours: number } | null
  coverage: { evidenceIds: string[] }
  citations: Record<string, ResultCitationDto>
  progress: {
    schemaVersion: string
    roadmapVersion: number
    milestones: RoadmapMilestoneProgress[]
  }
}

export type RoadmapLessonStatus = 'MAKING' | 'READY' | 'FAILED'
export type RoadmapLessonTopic = { name: string; detail: string }
export type RoadmapLessonReading = { title: string; sourceId: string | null; pages: string | null; citationId: string | null }
export type RoadmapLesson = {
  roadmapId: string
  milestoneId: string
  status: RoadmapLessonStatus
  title: string
  summary: string | null
  keyPoints: string[]
  topics: RoadmapLessonTopic[]
  readings: RoadmapLessonReading[]
  noteId: string | null
  errorCode: string | null
  updatedAt: string
}

const id = (value: string) => encodeURIComponent(value)

export const roadmapsApi = {
  /** Starts generating a learning roadmap (`POST /v1/roadmaps/generations`). */
  async generate(scope: GenerationScope, preferences: RoadmapPreferencesInput | undefined, idempotencyKey: string): Promise<GenerationAccepted> {
    const body = preferences ? { scope, preferences } : { scope }
    return (await apiFetch<GenerationAccepted>('/v1/roadmaps/generations', { method: 'POST', body, idempotencyKey })).data
  },
  /** Creates a new version while retaining selected milestone IDs and progress (`POST /v1/roadmaps/:id/replans`). */
  async replan(
    roadmapId: string,
    body: { baseVersionId: string; retainedMilestoneIds: string[]; preferences?: RoadmapPreferencesInput },
    idempotencyKey: string,
  ): Promise<GenerationAccepted> {
    return (await apiFetch<GenerationAccepted>(`/v1/roadmaps/${id(roadmapId)}/replans`, { method: 'POST', body, idempotencyKey })).data
  },
  /** Completes or reopens one milestone using CAS `expectedStateVersion` (`PUT /v1/roadmaps/:id/milestones/:milestoneId/progress`). */
  async updateProgress(
    roadmapId: string,
    milestoneId: string,
    body: { versionId: string; status: MilestoneStatus; expectedStateVersion: number },
    idempotencyKey: string,
  ): Promise<RoadmapProgressReceipt> {
    return (await apiFetch<RoadmapProgressReceipt>(
      `/v1/roadmaps/${id(roadmapId)}/milestones/${id(milestoneId)}/progress`,
      { method: 'PUT', body, idempotencyKey },
    )).data
  },
  /** Reads one step's lesson (`GET .../lesson`); 404 `ROADMAP_LESSON_NOT_FOUND` when none exists yet. */
  async lesson(roadmapId: string, milestoneId: string, signal?: AbortSignal): Promise<RoadmapLesson> {
    return (await apiFetch<RoadmapLesson>(`/v1/roadmaps/${id(roadmapId)}/milestones/${id(milestoneId)}/lesson`, { signal })).data
  },
  /** Starts writing the lesson, or returns the current one; a FAILED lesson is retried (`POST .../lesson`). */
  async startLesson(roadmapId: string, milestoneId: string): Promise<RoadmapLesson> {
    return (await apiFetch<RoadmapLesson>(`/v1/roadmaps/${id(roadmapId)}/milestones/${id(milestoneId)}/lesson`, { method: 'POST' })).data
  },
  /** Makes (or returns) the real note for a READY lesson (`POST .../lesson/note`). */
  async lessonNote(roadmapId: string, milestoneId: string): Promise<{ noteId: string }> {
    return (await apiFetch<{ noteId: string }>(`/v1/roadmaps/${id(roadmapId)}/milestones/${id(milestoneId)}/lesson/note`, { method: 'POST' })).data
  },
  /** Starts a 15-card deck for one step (`POST .../flashcards`). */
  async stepFlashcards(roadmapId: string, milestoneId: string): Promise<{ artifactId: string; created: boolean }> {
    return (await apiFetch<{ artifactId: string; created: boolean }>(`/v1/roadmaps/${id(roadmapId)}/milestones/${id(milestoneId)}/flashcards`, { method: 'POST' })).data
  },
  /** Reads generation status via shared `/v1/artifact-jobs/:id`. */
  async generation(jobId: string, signal?: AbortSignal): Promise<ArtifactGeneration> {
    return (await apiFetch<ArtifactGeneration>(`/v1/artifact-jobs/${id(jobId)}`, { signal })).data
  },
}
