import { describe, expect, it } from 'vitest'
import { buildEntitlementRows, entitlementsPlanLabel, formatAiAllowanceStatus } from './entitlementsModel'

describe('entitlementsModel', () => {
  it('labels each plan tier cleanly', () => {
    expect(entitlementsPlanLabel('FREE')).toBe('Free')
    expect(entitlementsPlanLabel('PRO')).toBe('Pro')
    expect(entitlementsPlanLabel('MAX')).toBe('Max')
  })

  it('formats finite Free meters with near/full/ok states', () => {
    const rows = buildEntitlementRows({
      plan: 'FREE',
      liveCollaboration: { usedMinutes: 150, limitMinutes: 180, resetsAt: '2026-12-01T00:00:00.000Z' },
      comments: { used: 30, limit: 30, resetsAt: '2026-12-01T00:00:00.000Z' },
      upgrade: { plan: 'PRO' },
    })
    expect(rows[0]).toMatchObject({ key: 'liveCollaboration', value: '150 / 180 min', state: 'near' })
    expect(rows[0].reset).toMatch(/^Resets /)
    expect(rows[1]).toMatchObject({ key: 'comments', value: '30 / 30', state: 'full' })
  })

  it('formats unmetered Pro/Max usage without reset text', () => {
    const rows = buildEntitlementRows({
      plan: 'PRO',
      liveCollaboration: { usedMinutes: 12, limitMinutes: null, resetsAt: '2026-12-01T00:00:00.000Z' },
      comments: { used: 5, limit: null, resetsAt: '2026-12-01T00:00:00.000Z' },
      upgrade: { plan: 'MAX' },
    })
    expect(rows[0]).toEqual({ key: 'liveCollaboration', label: 'Live collaboration', value: 'Unlimited', reset: null, state: 'unmetered' })
    expect(rows[1]).toEqual({ key: 'comments', label: 'Note comments', value: 'Unlimited', reset: null, state: 'unmetered' })
  })

  it('renders AI allowance status without leaking raw USD values', () => {
    const ok = formatAiAllowanceStatus({ remainingUsd: 0.75, resetsAt: '2026-12-01T00:00:00.000Z', limitedBy: 'user' })
    expect(ok).toBe('Available today')
    expect(ok).not.toContain('$')
    expect(formatAiAllowanceStatus({ remainingUsd: 0.08, resetsAt: '2026-12-01T00:00:00.000Z', limitedBy: 'user' })).toBe('Running low today')
    expect(formatAiAllowanceStatus({ remainingUsd: 0, resetsAt: '2026-12-01T00:00:00.000Z', limitedBy: 'user' })).toBe('Daily limit reached')
    expect(formatAiAllowanceStatus({ remainingUsd: 0, resetsAt: '2026-12-01T00:00:00.000Z', limitedBy: 'global' })).toBe('Temporarily paused')
  })
})
