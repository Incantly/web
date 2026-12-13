import { afterEach, describe, expect, it, vi } from 'vitest'
import { usersApi, usersKeys } from './users'

describe('usersApi', () => {
  afterEach(() => vi.restoreAllMocks())

  it('scopes query keys by userId', () => {
    expect(usersKeys.me('u_1')).toEqual(['users', 'me', 'u_1'])
  })

  it('calls GET, PATCH, and DELETE /v1/users/me', async () => {
    const profile = {
      id: 'u_1',
      email: 'ada@example.com',
      name: 'Ada',
      emailVerified: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(profile), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...profile, name: 'Grace' }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))

    expect(await usersApi.getMe()).toEqual(profile)
    expect(await usersApi.updateMe({ name: 'Grace' })).toEqual({ ...profile, name: 'Grace' })
    await usersApi.deleteMe()

    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('/v1/users/me')
    expect(fetchSpy.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchSpy.mock.calls[2]?.[1]?.method).toBe('DELETE')
  })
})
