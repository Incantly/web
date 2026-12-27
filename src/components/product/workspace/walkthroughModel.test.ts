import { describe, expect, it } from 'vitest'
import { TOUR_STEPS, isTourDone, markTourDone, tourStorageKey } from './walkthroughModel'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  }
}

describe('walkthroughModel', () => {
  it('has unique step ids and a selector on every non-centered step', () => {
    for (const steps of Object.values(TOUR_STEPS)) {
      const ids = steps.map((step) => step.id)
      expect(new Set(ids).size).toBe(ids.length)
      for (const step of steps) {
        if (step.area !== 'center') expect(step.selector).toBeTruthy()
        expect(step.title.length).toBeGreaterThan(0)
        expect(step.description.length).toBeGreaterThan(0)
      }
    }
  })

  it('keeps sidebar steps together so the sidebar opens and closes once', () => {
    const areas = TOUR_STEPS.workspace.map((step) => step.area)
    const firstPage = areas.indexOf('page')
    expect(areas.slice(firstPage).includes('sidebar')).toBe(false)
  })

  it('remembers completion per user and per tour', () => {
    const storage = memoryStorage()
    expect(isTourDone(storage, 'u1', 'workspace')).toBe(false)
    markTourDone(storage, 'u1', 'workspace')
    expect(isTourDone(storage, 'u1', 'workspace')).toBe(true)
    expect(isTourDone(storage, 'u1', 'note')).toBe(false)
    expect(isTourDone(storage, 'u2', 'workspace')).toBe(false)
    expect(tourStorageKey('u1', 'note')).toBe('incantly:tour:v1:u1:note')
  })

  it('treats blocked storage as done so it never nags', () => {
    const blocked = { getItem: () => { throw new Error('blocked') } }
    expect(isTourDone(blocked, 'u1', 'workspace')).toBe(true)
  })
})
