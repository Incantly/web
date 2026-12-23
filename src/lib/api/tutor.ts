import { apiFetch } from './client'

export type TutorTeachingStyle = 'socratic' | 'visual' | 'direct' | 'guided'
export type TutorSurface = 'notebook' | 'whiteboard' | 'note'

export interface TutorVoiceDto {
  id: string
  displayName: string
  tone: string
  description: string
}

export interface TutorPersonalityDto {
  id: string
  name: string
  tagline: string | null
  voiceName: string
  systemPrompt: string
  teachingStyle: TutorTeachingStyle
  defaultVisuals: boolean
  isPreset: boolean
  createdAt: string | null
  updatedAt: string | null
}

export interface CreateTutorPersonalityRequest {
  name: string
  tagline?: string
  voiceName: string
  systemPrompt: string
  teachingStyle?: TutorTeachingStyle
  defaultVisuals?: boolean
}

export interface TutorQuotaDto {
  cohort: 'free' | 'pro' | 'beta'
  window: 'week' | 'month'
  windowStartsAt: string
  limitMinutes: number
  usedMinutes: number
  remainingMinutes: number
}

export interface StartTutorSessionRequest {
  personalityId?: string
  voiceName?: string
  surface: TutorSurface
  boardId?: string
  noteId?: string
  spaceId?: string
}

export interface StartTutorSessionResponse {
  session: {
    id: string
    personalityId: string
    personalityName: string
    voiceName: string
    surface: TutorSurface
    boardId: string | null
    noteId: string | null
    spaceId: string | null
    status: string
    startedAt: string
    expiresAt: string
  }
  live: {
    token: string
    model: string
    apiVersion: 'v1alpha'
    voiceName: string
    expiresAt: string
    newSessionExpiresAt: string
    tools: unknown[]
  }
  quota: TutorQuotaDto
}

export interface ExecuteTutorToolResponse {
  ok: boolean
  toolName: string
  modelResponse: Record<string, unknown>
  clientAction?: Record<string, unknown>
}

const id = (value: string) => encodeURIComponent(value)

export const tutorApi = {
  async listVoices(signal?: AbortSignal): Promise<TutorVoiceDto[]> {
    const res = await apiFetch<{ items: TutorVoiceDto[] }>('/v1/tutor/voices', { signal })
    return res.data.items
  },
  async getQuota(signal?: AbortSignal): Promise<TutorQuotaDto> {
    return (await apiFetch<TutorQuotaDto>('/v1/tutor/quota', { signal })).data
  },
  async listPersonalities(signal?: AbortSignal): Promise<TutorPersonalityDto[]> {
    const res = await apiFetch<{ items: TutorPersonalityDto[] }>('/v1/tutor/personalities', { signal })
    return res.data.items
  },
  async createPersonality(body: CreateTutorPersonalityRequest): Promise<TutorPersonalityDto> {
    return (await apiFetch<TutorPersonalityDto>('/v1/tutor/personalities', { method: 'POST', body })).data
  },
  async deletePersonality(personalityId: string): Promise<void> {
    await apiFetch<void>(`/v1/tutor/personalities/${id(personalityId)}`, { method: 'DELETE' })
  },
  async startSession(body: StartTutorSessionRequest): Promise<StartTutorSessionResponse> {
    return (await apiFetch<StartTutorSessionResponse>('/v1/tutor/sessions', { method: 'POST', body })).data
  },
  async executeTool(
    sessionId: string,
    body: { name: string; args: Record<string, unknown> },
  ): Promise<ExecuteTutorToolResponse> {
    return (
      await apiFetch<ExecuteTutorToolResponse>(`/v1/tutor/sessions/${id(sessionId)}/tools`, {
        method: 'POST',
        body,
      })
    ).data
  },
  async endSession(
    sessionId: string,
    body: {
      audioMs?: number
      snapshotCount?: number
      inputTokens?: number
      outputTokens?: number
      imageTokens?: number
      reason?: string
      providerErrorCode?: number
      providerErrorMessage?: string
    } = {},
  ) {
    return (await apiFetch(`/v1/tutor/sessions/${id(sessionId)}/end`, { method: 'POST', body })).data
  },
}
