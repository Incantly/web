import { afterEach, describe, expect, it, vi } from 'vitest'
import { roadmapsApi } from './roadmaps'

describe('roadmapsApi', () => {
  afterEach(() => vi.restoreAllMocks())

  it('calls generate, replan, and milestone progress routes', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    await roadmapsApi.generate({ kind: 'LIBRARY' }, { goal: 'Learn SQL', startingLevel: 'BEGINNER', hoursPerWeek: 4 }, 'key-1')
    await roadmapsApi.replan('rm_1', { baseVersionId: 'v_1', retainedMilestoneIds: ['m1'], preferences: { hoursPerWeek: 5 } }, 'key-2')
    await roadmapsApi.updateProgress('rm_1', 'm1', { versionId: 'v_1', status: 'DONE', expectedStateVersion: 0 }, 'key-3')

    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('/v1/roadmaps/generations')
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain('/v1/roadmaps/rm_1/replans')
    expect(String(fetchSpy.mock.calls[2]?.[0])).toContain('/v1/roadmaps/rm_1/milestones/m1/progress')
    expect(fetchSpy.mock.calls[2]?.[1]?.method).toBe('PUT')
  })
})
