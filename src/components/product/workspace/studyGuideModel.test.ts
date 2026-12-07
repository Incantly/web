import { describe, expect, it } from 'vitest'
import { transition } from '../../../lib/state-machine'
import {
  DEFAULT_GUIDE_PREFERENCES,
  allowedTopicDepths,
  buildGuidePreferences,
  guideGenerationOutcome,
  moveOutlineTopic,
  outlineRevisionMachine,
  setOutlineTopicDepth,
  toggleOutlineTopic,
} from './studyGuideModel'

describe('studyGuideModel', () => {
  it('bounds allowed topic depths to the request detail', () => {
    expect(allowedTopicDepths('QUICK')).toEqual(['QUICK'])
    expect(allowedTopicDepths('STANDARD')).toEqual(['QUICK', 'STANDARD'])
    expect(allowedTopicDepths('COMPREHENSIVE')).toEqual(['QUICK', 'STANDARD', 'DETAILED', 'COMPREHENSIVE'])
  })

  it('builds preferences and enforces OBJECTIVES + EXPLANATIONS for CUSTOM template', () => {
    expect(buildGuidePreferences({
      ...DEFAULT_GUIDE_PREFERENCES,
      title: '  OS Notes  ',
      template: 'CUSTOM',
      customSections: ['KEY_TERMS', 'EXAMPLES'],
    })).toEqual({
      title: 'OS Notes',
      language: 'en',
      template: 'CUSTOM',
      detail: 'STANDARD',
      difficulty: 'INTERMEDIATE',
      customSections: ['OBJECTIVES', 'EXPLANATIONS', 'KEY_TERMS', 'EXAMPLES'],
    })
  })

  it('classifies AWAITING_OUTLINE_APPROVAL separately from pending and failed', () => {
    expect(guideGenerationOutcome('AWAITING_OUTLINE_APPROVAL')).toBe('awaiting_outline')
    expect(guideGenerationOutcome('COMPLETED')).toBe('ready')
    expect(guideGenerationOutcome('CANCELED')).toBe('canceled')
    expect(guideGenerationOutcome('FAILED')).toBe('failed')
    expect(guideGenerationOutcome('GENERATING')).toBe('pending')
  })

  it('reorders, toggles, and updates depth on outline topics', () => {
    const base = [{ id: 's1', depth: 'STANDARD' as const }, { id: 's2', depth: 'QUICK' as const }]
    expect(moveOutlineTopic(base, 0, 1).map((t) => t.id)).toEqual(['s2', 's1'])
    expect(toggleOutlineTopic(base, 's3', 'STANDARD').map((t) => t.id)).toEqual(['s1', 's2', 's3'])
    expect(toggleOutlineTopic(base, 's1', 'STANDARD').map((t) => t.id)).toEqual(['s2'])
    expect(setOutlineTopicDepth(base, 's2', 'DETAILED')[1].depth).toBe('DETAILED')
  })

  it('runs explicit outlineRevisionMachine and refuses duplicate SUBMIT while saving', () => {
    let state = transition(outlineRevisionMachine, { tag: 'idle', error: null }, { type: 'SUBMIT', approve: false })
    expect(state).toEqual({ tag: 'saving', approve: false, error: null })
    expect(transition(outlineRevisionMachine, state, { type: 'SUBMIT', approve: true })).toBe(state)
    state = transition(outlineRevisionMachine, state, { type: 'CONFLICT', error: new Error('stale') })
    expect(state.tag).toBe('conflict')
    state = transition(outlineRevisionMachine, state, { type: 'SUBMIT', approve: true })
    state = transition(outlineRevisionMachine, state, { type: 'APPROVED' })
    expect(state.tag).toBe('approved')
  })
})
