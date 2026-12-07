import type { EntitlementsPlan, EntitlementsUsage } from '../../../lib/api/entitlements'
import type { AiAllowance } from '../../../lib/api/ai'

export type EntitlementMeterState = 'ok' | 'near' | 'full' | 'unmetered'

export type EntitlementMeterRow = {
  key: 'liveCollaboration' | 'comments'
  label: string
  value: string
  reset: string | null
  state: EntitlementMeterState
}

function formatResetDate(iso: string): string | null {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return null
  return `Resets ${new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
}

function meterState(used: number, limit: number | null): EntitlementMeterState {
  if (limit === null) return 'unmetered'
  if (limit <= 0 || used >= limit) return 'full'
  if (used / limit >= 0.8) return 'near'
  return 'ok'
}

export function entitlementsPlanLabel(plan: EntitlementsPlan): string {
  switch (plan) {
    case 'PRO':
      return 'Pro'
    case 'MAX':
      return 'Max'
    default:
      return 'Free'
  }
}

/**
 * Formats `/v1/entitlements/usage` into display rows for Settings.
 * Keeps Pro/Max unmetered values clean and shows finite meters for Free.
 */
export function buildEntitlementRows(usage: EntitlementsUsage): EntitlementMeterRow[] {
  const live = usage.liveCollaboration
  const comments = usage.comments
  return [
    {
      key: 'liveCollaboration',
      label: 'Live collaboration',
      value: live.limitMinutes === null ? 'Unlimited' : `${live.usedMinutes} / ${live.limitMinutes} min`,
      reset: live.limitMinutes === null ? null : formatResetDate(live.resetsAt),
      state: meterState(live.usedMinutes, live.limitMinutes),
    },
    {
      key: 'comments',
      label: 'Note comments',
      value: comments.limit === null ? 'Unlimited' : `${comments.used} / ${comments.limit}`,
      reset: comments.limit === null ? null : formatResetDate(comments.resetsAt),
      state: meterState(comments.used, comments.limit),
    },
  ]
}

/**
 * Formats daily AI allowance as a user-friendly status without ever
 * surfacing internal USD spend or budget ceilings.
 */
export function formatAiAllowanceStatus(allowance: AiAllowance): string {
  if (!Number.isFinite(allowance.remainingUsd) || allowance.remainingUsd <= 0) {
    return allowance.limitedBy === 'global' ? 'Temporarily paused' : 'Daily limit reached'
  }
  if (allowance.remainingUsd < 0.15) return 'Running low today'
  return 'Available today'
}
