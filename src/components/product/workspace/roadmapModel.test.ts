import { describe, expect, it } from 'vitest'
import { transition } from '../../../lib/state-machine'
import {
  DEFAULT_ROADMAP_PREFERENCES,
  buildPathRows,
  currentMilestoneId,
  lessonPhase,
  lessonPollInterval,
  roadmapProgressLabel,
  selectMilestoneId,
  toReadItems,
  toReadLabel,
  pathSections,
  pathShift,
  upNextSectionId,
  sectionEyebrow,
  buildRoadmapPreferences,
  clarificationMachine,
  milestoneProgressMachine,
  nextMilestoneStatus,
  parseRoadmapHours,
  roadmapCompletionSummary,
  roadmapGenerationOutcome,
} from './roadmapModel'
import type { RoadmapContent, RoadmapLesson } from '../../../lib/api/roadmaps'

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

  describe('path', () => {
    const roadmap = {
      milestones: [
        { id: 'a', title: 'A', effortHours: 2, checkpoints: ['c1', 'c2'] },
        { id: 'b', title: 'B', effortHours: 3, checkpoints: ['c3'] },
        { id: 'c', title: 'C', effortHours: 1, checkpoints: [] },
      ],
      progress: { milestones: [{ milestoneId: 'a', status: 'DONE' }] },
    } as unknown as RoadmapContent
    const lesson = (over: Partial<RoadmapLesson>): RoadmapLesson => ({
      roadmapId: 'r', milestoneId: 'b', status: 'READY', title: 'B', summary: 's', keyPoints: [], topics: [],
      readings: [{ title: 'Ch 1', sourceId: null, pages: 'p. 3-9', citationId: null }, { title: 'Ch 2', sourceId: null, pages: null, citationId: null }],
      noteId: null, errorCode: null, updatedAt: '', ...over,
    })

    it('draws each step as a section with lesson, flashcards and check-off buttons on a winding path', () => {
      const sections = pathSections(roadmap)
      expect(sections.map((s) => s.state)).toEqual(['done', 'current', 'upcoming'])
      expect(sections[1].nodes.map((n) => n.kind)).toEqual(['lesson', 'cards', 'finish'])
      // The wind runs on across sections: the 4th button overall is the first of step 2.
      expect(sections[1].nodes[0].shift).toBe(pathShift(3))
      expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(pathShift)).toEqual([0, -0.9, -1.4, -0.9, 0, 0.9, 1.4, 0.9, 0])
      expect(sectionEyebrow(sections[1], 3)).toBe('Step 2 of 3 · 3h')
    })

    it('shows Up next for the step after the current one, and none when all are done', () => {
      expect(upNextSectionId(pathSections(roadmap))).toBe('c')
      const allDone = { ...roadmap, progress: { milestones: ['a', 'b', 'c'].map((milestoneId) => ({ milestoneId, status: 'DONE' })) } } as unknown as RoadmapContent
      expect(upNextSectionId(pathSections(allDone))).toBeNull()
    })

    it('finds the current step and marks dots', () => {
      expect(currentMilestoneId(roadmap)).toBe('b')
      expect(buildPathRows(roadmap, 'b').map((r) => [r.dot, r.selected])).toEqual([['done', false], ['current', true], ['todo', false]])
    })

    it('opens the current step, or the last when all are done, and drops a stale pick', () => {
      expect(selectMilestoneId(roadmap, null)).toBe('b')
      expect(selectMilestoneId(roadmap, 'c')).toBe('c')
      expect(selectMilestoneId(roadmap, 'gone')).toBe('b')
      const allDone = { ...roadmap, progress: { milestones: ['a', 'b', 'c'].map((milestoneId) => ({ milestoneId, status: 'DONE' })) } } as unknown as RoadmapContent
      expect(currentMilestoneId(allDone)).toBeNull()
      expect(selectMilestoneId(allDone, null)).toBe('c')
    })

    it('uses checkpoints until the lesson is ready, then its readings', () => {
      const b = roadmap.milestones[1]!
      expect(toReadItems(b, null)).toEqual(['c3'])
      expect(toReadItems(b, lesson({ status: 'MAKING' }))).toEqual(['c3'])
      expect(toReadItems(b, lesson({}))).toEqual(['Ch 1 (p. 3-9)', 'Ch 2'])
      expect(buildPathRows(roadmap, null, { b: lesson({}) })[1]?.toRead).toBe(2)
    })

    it('labels progress and reading counts', () => {
      expect(roadmapProgressLabel(1, 4)).toBe('1 of 4 done')
      expect(toReadLabel(3)).toBe('3 to read')
    })

    it('polls until the lesson is ready or failed', () => {
      expect(lessonPhase(null)).toBe('loading')
      expect(lessonPhase(lesson({ status: 'MAKING' }))).toBe('making')
      expect(lessonPollInterval(undefined)).toBeGreaterThan(0)
      expect(lessonPollInterval(lesson({ status: 'MAKING' }))).toBeGreaterThan(0)
      expect(lessonPollInterval(lesson({}))).toBe(false)
      expect(lessonPollInterval(lesson({ status: 'FAILED' }))).toBe(false)
    })
  })
})
