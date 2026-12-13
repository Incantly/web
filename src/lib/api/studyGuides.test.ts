import { afterEach, describe, expect, it, vi } from 'vitest'
import { studyGuidesApi, studyGuidesKeys } from './studyGuides'

describe('studyGuidesApi', () => {
  afterEach(() => vi.restoreAllMocks())

  it('scopes outline keys by userId', () => {
    expect(studyGuidesKeys.outline('u_1', 'job_1')).toEqual(['study-guide-outline', 'u_1', 'job_1'])
  })

  it('calls generate, outline, reviseOutline, resume, and regenerate routes with idempotency keys', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    await studyGuidesApi.generate({ kind: 'LIBRARY' }, { template: 'TOPIC_MASTERY', detail: 'STANDARD' }, 'key-1')
    await studyGuidesApi.outline('job_1')
    await studyGuidesApi.reviseOutline('job_1', { expectedStateVersion: 2, topics: [{ id: 's1', depth: 'STANDARD' }], approve: true }, 'key-2')
    await studyGuidesApi.resume('job_1', 'key-3')
    await studyGuidesApi.regenerate('guide_1', ['s1'], 'key-4')

    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('/v1/study-guides/generations')
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain('/v1/study-guides/generations/job_1/outline')
    expect(String(fetchSpy.mock.calls[2]?.[0])).toContain('/v1/study-guides/generations/job_1/outline')
    expect(fetchSpy.mock.calls[2]?.[1]?.method).toBe('POST')
    expect(String(fetchSpy.mock.calls[3]?.[0])).toContain('/v1/study-guides/generations/job_1/resume')
    expect(String(fetchSpy.mock.calls[4]?.[0])).toContain('/v1/study-guides/guide_1/regenerations')
  })
})
