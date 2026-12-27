import { apiFetch, type ApiFetchInit } from './client'

async function call<T>(path: string, init?: ApiFetchInit): Promise<T> {
  const res = await apiFetch<T>(path, init)
  return res.data
}

export type SpaceGrantRole = 'VIEWER' | 'EDITOR'

export interface SpaceCollaboratorDto {
  id: string
  role: SpaceGrantRole
  version: number
  createdAt: string
  user: {
    id: string
    name: string
    avatarUrl: string | null
  }
}

export interface SpaceCollaboratorsResponse {
  myRole: 'OWNER' | SpaceGrantRole
  owner: {
    id: string
    name: string
    avatarUrl: string | null
  }
  grants: SpaceCollaboratorDto[]
}

export interface SharedSpaceSummaryDto {
  grantId: string
  role: SpaceGrantRole
  sharedAt: string
  space: {
    id: string
    name: string
    description: string | null
    icon: string | null
    cover: string | null
    owner: {
      id: string
      name: string
      avatarUrl: string | null
    }
  }
}

export interface FlashcardTeamCardSummary {
  cardId: string
  mastered: number
  learning: number
  reviewedBy: number
}

export interface FlashcardTeamParticipant {
  user: {
    id: string
    name: string
    avatarUrl: string | null
  }
  mastered: number
  reviewed: number
  total: number
}

export interface FlashcardTeamProgressDto {
  artifactId: string
  versionId: string | null
  canEdit: boolean
  excludedCardIds: string[]
  cards: FlashcardTeamCardSummary[]
  participants: FlashcardTeamParticipant[]
}

export type StudySessionKind = 'QUIZ' | 'TEST' | 'FLASHCARDS'
export type StudySessionMode = 'LIVE' | 'ASYNC'
export type StudyRevealPolicy = 'ON_END' | 'AFTER_EACH'

export interface StudySessionDto {
  id: string
  artifactId: string
  spaceId: string | null
  kind: StudySessionKind
  mode: StudySessionMode
  status: 'ACTIVE' | 'ENDED'
  revealPolicy: StudyRevealPolicy
  endsAt: string | null
  createdAt: string
  endedAt: string | null
  participantCount?: number
  submittedCount?: number
}

export interface StudySessionParticipantResult {
  attemptId: string
  user: {
    id: string
    name: string
    avatarUrl: string | null
  }
  state: 'IN_PROGRESS' | 'SUBMITTED'
  score: number | null
  maxScore: number | null
  submittedAt: string | null
  grading: Record<string, { correct?: boolean; points?: number; maxPoints?: number }> | null
}

export interface StudySessionResultsDto {
  session: {
    id: string
    artifactId: string
    kind: StudySessionKind
    mode: StudySessionMode
    status: 'ACTIVE' | 'ENDED'
    revealPolicy: StudyRevealPolicy
    endsAt: string | null
  }
  canReveal: boolean
  myState: 'IN_PROGRESS' | 'SUBMITTED' | null
  participants: StudySessionParticipantResult[]
}

// ── Shared Spaces ─────────────────────────────────────────────────────────────

export function listSharedSpaces(): Promise<{ items: SharedSpaceSummaryDto[] }> {
  return call('/v1/spaces/shared-with-me')
}

export function listSpaceCollaborators(spaceId: string): Promise<SpaceCollaboratorsResponse> {
  return call(`/v1/spaces/${encodeURIComponent(spaceId)}/grants`)
}

export function shareSpace(
  spaceId: string,
  body: { email: string; role: SpaceGrantRole },
): Promise<SpaceCollaboratorDto> {
  return call(`/v1/spaces/${encodeURIComponent(spaceId)}/grants`, {
    method: 'POST',
    body,
  })
}

export function updateSpaceGrantRole(
  spaceId: string,
  grantId: string,
  role: SpaceGrantRole,
): Promise<SpaceCollaboratorDto> {
  return call(`/v1/spaces/${encodeURIComponent(spaceId)}/grants/${encodeURIComponent(grantId)}`, {
    method: 'PATCH',
    body: { role },
  })
}

export function revokeSpaceGrant(spaceId: string, grantId: string): Promise<{ ok: true }> {
  return call(`/v1/spaces/${encodeURIComponent(spaceId)}/grants/${encodeURIComponent(grantId)}`, {
    method: 'DELETE',
  })
}

// ── Collaborative Flashcards ──────────────────────────────────────────────────

export function getFlashcardTeamProgress(artifactId: string): Promise<FlashcardTeamProgressDto> {
  return call(`/v1/collab-study/flashcards/${encodeURIComponent(artifactId)}/team-progress`)
}

export function updateFlashcardCuration(
  artifactId: string,
  excludedCardIds: string[],
): Promise<{ artifactId: string; excludedCardIds: string[] }> {
  return call(`/v1/collab-study/flashcards/${encodeURIComponent(artifactId)}/curation`, {
    method: 'PATCH',
    body: { excludedCardIds },
  })
}

export function seedMyFlashcards(
  artifactId: string,
  cardIds: string[],
): Promise<{ seeded: number }> {
  return call(`/v1/collab-study/flashcards/${encodeURIComponent(artifactId)}/seed-my-cards`, {
    method: 'POST',
    body: { cardIds },
  })
}

// ── Collaborative Quizzes & Timed Tests ───────────────────────────────────────

export function listArtifactStudySessions(
  artifactId: string,
): Promise<{ sessions: StudySessionDto[] }> {
  return call(`/v1/collab-study/artifacts/${encodeURIComponent(artifactId)}/sessions`)
}

export function createStudySession(body: {
  artifactId: string
  kind: StudySessionKind
  mode?: StudySessionMode
  revealPolicy?: StudyRevealPolicy
  durationMinutes?: number
}): Promise<StudySessionDto> {
  return call('/v1/collab-study/sessions', {
    method: 'POST',
    body,
  })
}

export function joinStudySessionAttempt(sessionId: string): Promise<{
  attempt: { id: string; state: 'IN_PROGRESS' | 'SUBMITTED' }
  created: boolean
}> {
  return call(`/v1/collab-study/sessions/${encodeURIComponent(sessionId)}/join-attempt`, {
    method: 'POST',
  })
}

export function endStudySession(sessionId: string): Promise<{ sessionId: string; status: 'ENDED' }> {
  return call(`/v1/collab-study/sessions/${encodeURIComponent(sessionId)}/end`, {
    method: 'POST',
  })
}

export function getStudySessionResults(sessionId: string): Promise<StudySessionResultsDto> {
  return call(`/v1/collab-study/sessions/${encodeURIComponent(sessionId)}/results`)
}
