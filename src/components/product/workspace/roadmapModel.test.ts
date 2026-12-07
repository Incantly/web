import { describe, expect, it } from 'vitest'
import { transition } from '../../../lib/state-machine'
import {
  DEFAULT_ROADMAP_PREFERENCES,
  buildRoadmapPreferences,
  clarificationMachine,
  milestoneProgressMachine,
  nextMilestoneStatus,
  parseRoadmapHours,
  roadmapCompletionSummary,
  roadmapGenerationOutcome,
} from './roadmapModel'
import type { RoadmapContent } from '../../../lib/api/roadmaps'

describe('roadmapModel', () => {
  it('snaps hoursPerWeek to half-hour increments within 0.5–80', () => {
    expect(parseRoadmapHours('3.4')).toBe(3.5)
    expect(parseRoadmapHours('0.1')).toBe(0.5)
    expect(parseRoadmapHours('120')).toBe(80)
    expect(parseRoadmapHours('')).toBeUndefined()
  })

  it('builds preferences with valid ISO date and omits invalid dates', () => {
    expect(buildRoadmapPreferences({
      ...DEFAULT_ROADMAP_PREFERENCES,
      goal: '  Master SQL joins  ',
      hoursPerWeek: '3.5',
      deadline: '2026-12-31',
    })).toEqual({
      goal: 'Master SQL joins',
      startingLevel: 'BEGINNER',
      hoursPerWeek: 3.5,
      deadline: '2026-12-31',
      language: 'en',
    })
    expect(buildRoadmapPreferences({ ...DEFAULT_ROADMAP_PREFERENCES, deadline: 'not-a-date' }).deadline).toBeUndefined()
  })

  it('classifies AWAITING_CLARIFICATION and computes completion summary', () => {
    expect(roadmapGenerationOutcome('AWAITING_CLARIFICATION')).toBe('awaiting_clarification')
    expect(nextMilestoneStatus('NOT_STARTED')).toBe('DONE')
    expect(nextMilestoneStatus('DONE')).toBe('NOT_STARTED')
    const content = {
      milestones: [{ id: 'm1' }, { id: 'm2' }],
      progress: {
        schemaVersion: 'roadmap-progress-v1',
        roadmapVersion: 1,
        milestones: [
          { milestoneId: 'm1', status: 'DONE', completedAt: '2026-01-01T00:00:00Z', reopenedAt: null, stateVersion: 1 },
          { milestoneId: 'm2', status: 'NOT_STARTED', completedAt: null, reopenedAt: null, stateVersion: 0 },
        ],
      },
    } as unknown as RoadmapContent
    expect(roadmapCompletionSummary(content)).toEqual({ done: 1, total: 2, percent: 50 })
  })

  it('runs clarificationMachine and milestoneProgressMachine explicitly', () => {
    let c = transition(clarificationMachine, { tag: 'idle', error: null }, { type: 'SUBMIT' })
    expect(c.tag).toBe('submitting')
    expect(transition(clarificationMachine, c, { type: 'SUBMIT' })).toBe(c)
    c = transition(clarificationMachine, c, { type: 'SUCCEED' })
    expect(c.tag).toBe('submitted')

    let m = transition(milestoneProgressMachine, { tag: 'idle', milestoneId: null, error: null }, { type: 'TOGGLE', milestoneId: 'm1' })
    expect(m).toEqual({ tag: 'saving', milestoneId: 'm1', error: null })
    expect(transition(milestoneProgressMachine, m, { type: 'TOGGLE', milestoneId: 'm2' })).toBe(m)
    m = transition(milestoneProgressMachine, m, { type: 'CONFLICT', error: new Error('stale') })
    expect(m.tag).toBe('conflict')
  })
})
