import { apiFetch } from './client'

export type UserProfile = {
  id: string
  email: string
  name: string | null
  emailVerified: boolean
  createdAt: string
  updatedAt: string
}

export const usersKeys = {
  me: (userId: string) => ['users', 'me', userId] as const,
}

export const usersApi = {
  /** Reads the signed-in user's profile (`GET /v1/users/me`). */
  async getMe(signal?: AbortSignal): Promise<UserProfile> {
    return (await apiFetch<UserProfile>('/v1/users/me', { signal })).data
  },
  /** Updates the signed-in user's display name (`PATCH /v1/users/me`). */
  async updateMe(body: { name: string }): Promise<UserProfile> {
    return (await apiFetch<UserProfile>('/v1/users/me', { method: 'PATCH', body })).data
  },
  /** Permanently deletes the signed-in user's account (`DELETE /v1/users/me`). */
  async deleteMe(): Promise<void> {
    await apiFetch<void>('/v1/users/me', { method: 'DELETE' })
  },
}
