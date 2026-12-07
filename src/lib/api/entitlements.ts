import { apiFetch } from './client'

export type EntitlementsPlan = 'FREE' | 'PRO' | 'MAX'

export type LiveCollaborationUsage = {
  usedMinutes: number
  limitMinutes: number | null
  resetsAt: string
}

export type CommentsUsage = {
  used: number
  limit: number | null
  resetsAt: string
}

export type EntitlementsUsage = {
  plan: EntitlementsPlan
  liveCollaboration: LiveCollaborationUsage
  comments: CommentsUsage
  upgrade: { plan: 'PRO' | 'MAX' } | null
}

export const entitlementsKeys = {
  usage: (userId: string) => ['entitlements', 'usage', userId] as const,
}

export const entitlementsApi = {
  /** Reads live collaboration minutes, comments usage, plan, and upgrade hint (`GET /v1/entitlements/usage`). */
  async usage(signal?: AbortSignal): Promise<EntitlementsUsage> {
    return (await apiFetch<EntitlementsUsage>('/v1/entitlements/usage', { signal })).data
  },
}
