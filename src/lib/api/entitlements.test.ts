import { afterEach, describe, expect, it, vi } from 'vitest'
import { entitlementsApi, entitlementsKeys } from './entitlements'

describe('entitlementsApi', () => {
  afterEach(() => vi.restoreAllMocks())

  it('scopes query keys by userId', () => {
    expect(entitlementsKeys.usage('u_1')).toEqual(['entitlements', 'usage', 'u_1'])
  })

  it('fetches GET /v1/entitlements/usage', async () => {
    const payload = {
      plan: 'FREE',
      liveCollaboration: { usedMinutes: 12, limitMinutes: 180, resetsAt: '2026-12-01T00:00:00.000Z' },
      comments: { used: 3, limit: 30, resetsAt: '2026-12-01T00:00:00.000Z' },
      upgrade: { plan: 'PRO' },
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    const result = await entitlementsApi.usage()
    expect(result).toEqual(payload)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('/v1/entitlements/usage')
  })
})
