import { describe, expect, it } from 'vitest'
import { transition } from '../../../lib/state-machine'
import {
  DEFAULT_LESSON_PLAN_PREFERENCES,
  buildLessonPlanPreferences,
  lessonPlanFormError,
  lessonPlanGenerationOutcome,
  lessonRegenMachine,
  parseObjectives,
} from './lessonPlanModel'

describe('lessonPlanModel', () => {
  it('parses up to 12 non-empty objectives and validates required fields', () => {
    expect(parseObjectives('  Obj 1 \n\n Obj 2  ')).toEqual(['Obj 1', 'Obj 2'])
    expect(lessonPlanFormError(DEFAULT_LESSON_PLAN_PREFERENCES)).toMatch(/objective/i)
    expect(lessonPlanFormError({ ...DEFAULT_LESSON_PLAN_PREFERENCES, objectivesText: 'Explain DNS' })).toBeNull()
  })

  it('builds preferences for lessons or minutes sizing modes', () => {
    const byLessons = buildLessonPlanPreferences({ ...DEFAULT_LESSON_PLAN_PREFERENCES, objectivesText: 'Explain DNS', lessonCount: 4 })
    expect(byLessons.lessonCount).toBe(4)
    expect(byLessons.totalMinutes).toBeUndefined()

    const byMinutes = buildLessonPlanPreferences({ ...DEFAULT_LESSON_PLAN_PREFERENCES, objectivesText: 'Explain DNS', sizingMode: 'minutes', totalMinutes: 180 })
    expect(byMinutes.totalMinutes).toBe(180)
    expect(byMinutes.lessonCount).toBeUndefined()
  })

  it('runs explicit lessonRegenMachine and refuses CANCEL while working', () => {
    expect(lessonPlanGenerationOutcome('COMPLETED')).toBe('ready')
    let state = transition(lessonRegenMachine, { tag: 'idle', target: null, error: null }, {
      type: 'REQUEST',
      target: { lessonId: 'l1', label: 'Lesson 1' },
    })
    expect(state.tag).toBe('confirming')
    state = transition(lessonRegenMachine, state, { type: 'CONFIRM' })
    expect(state.tag).toBe('working')
    expect(transition(lessonRegenMachine, state, { type: 'CANCEL' })).toBe(state)
    state = transition(lessonRegenMachine, state, { type: 'SUCCEED' })
    expect(state.tag).toBe('idle')
  })
})
