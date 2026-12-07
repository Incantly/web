import { afterEach, describe, expect, it, vi } from 'vitest'
import { lessonPlansApi } from './lessonPlans'

describe('lessonPlansApi', () => {
  afterEach(() => vi.restoreAllMocks())

  it('calls generate, resume, and regenerate routes', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    await lessonPlansApi.generate({ kind: 'LIBRARY' }, { objectives: ['Explain DNS'], lessonCount: 2 }, 'key-1')
    await lessonPlansApi.resume('job_1', 'key-2')
    await lessonPlansApi.regenerate('lp_1', { baseVersionId: 'v_1', lessonId: 'l1', activityId: 'l1-reading' }, 'key-3')

    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('/v1/lesson-plans/generations')
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain('/v1/lesson-plans/generations/job_1/resume')
    expect(String(fetchSpy.mock.calls[2]?.[0])).toContain('/v1/lesson-plans/lp_1/regenerations')
  })
})
