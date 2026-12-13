import type { GenerationState } from '../../../lib/api/artifacts'
import type {
  MilestoneStatus,
  RoadmapContent,
  RoadmapLevel,
  RoadmapMilestoneProgress,
  RoadmapPreferencesInput,
} from '../../../lib/api/roadmaps'
import { defineMachine } from '../../../lib/state-machine'

export const ROADMAP_LEVELS: { value: RoadmapLevel; label: string; help: string }[] = [
  { value: 'BEGINNER', label: 'Beginner', help: 'Start from core foundations.' },
  { value: 'INTERMEDIATE', label: 'Intermediate', help: 'Build on working familiarity.' },
  { value: 'ADVANCED', label: 'Advanced', help: 'Focus on synthesis and edge cases.' },
]

export const ROADMAP_HOURS_MIN = 0.5
export const ROADMAP_HOURS_MAX = 80
export const ROADMAP_RETAIN_MAX = 20

export type RoadmapPreferencesForm = {
  title: string
  goal: string
  startingLevel: RoadmapLevel | ''
  hoursPerWeek: string
  deadline: string
  desiredOutcome: string
  language: string
}

export const DEFAULT_ROADMAP_PREFERENCES: RoadmapPreferencesForm = {
  title: '',
  goal: '',
  startingLevel: 'BEGINNER',
  hoursPerWeek: '4',
  deadline: '',
  desiredOutcome: '',
  language: 'en',
}

/** Rounds hours to half-hour increments within 0.5–80, or returns undefined if blank/invalid. */
export function parseRoadmapHours(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const num = Number(trimmed)
  if (!Number.isFinite(num)) return undefined
  const snapped = Math.round(num * 2) / 2
  return Math.min(ROADMAP_HOURS_MAX, Math.max(ROADMAP_HOURS_MIN, snapped))
}

export function buildRoadmapPreferences(form: RoadmapPreferencesForm): RoadmapPreferencesInput {
  const title = form.title.trim().slice(0, 160)
  const goal = form.goal.trim().slice(0, 280)
  const desiredOutcome = form.desiredOutcome.trim().slice(0, 280)
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(form.deadline.trim()) ? form.deadline.trim() : undefined
  const hoursPerWeek = parseRoadmapHours(form.hoursPerWeek)
  const language = form.language.trim() || 'en'
  return {
    ...(title ? { title } : {}),
    ...(goal ? { goal } : {}),
    ...(form.startingLevel ? { startingLevel: form.startingLevel } : {}),
    ...(hoursPerWeek !== undefined ? { hoursPerWeek } : {}),
    ...(deadline ? { deadline } : {}),
    ...(desiredOutcome ? { desiredOutcome } : {}),
    language,
  }
}

export function roadmapGenerationOutcome(
  state: GenerationState,
): 'pending' | 'awaiting_clarification' | 'ready' | 'failed' | 'canceled' {
  if (state === 'COMPLETED') return 'ready'
  if (state === 'AWAITING_CLARIFICATION') return 'awaiting_clarification'
  if (state === 'CANCELED') return 'canceled'
  if (state === 'FAILED' || state === 'EXPIRED') return 'failed'
  return 'pending'
}

export function milestoneProgressMap(roadmap: RoadmapContent): Record<string, RoadmapMilestoneProgress> {
  const map: Record<string, RoadmapMilestoneProgress> = {}
  for (const entry of roadmap.progress.milestones) {
    map[entry.milestoneId] = entry
  }
  return map
}

export function roadmapCompletionSummary(roadmap: RoadmapContent): { done: number; total: number; percent: number } {
  const total = roadmap.milestones.length
  if (total === 0) return { done: 0, total: 0, percent: 0 }
  const byId = milestoneProgressMap(roadmap)
  const done = roadmap.milestones.filter((m) => byId[m.id]?.status === 'DONE').length
  return { done, total, percent: Math.round((done / total) * 100) }
}

export function nextMilestoneStatus(current: MilestoneStatus): MilestoneStatus {
  return current === 'DONE' ? 'NOT_STARTED' : 'DONE'
}

/** Explicit state machine for answering roadmap clarification questions (`AWAITING_CLARIFICATION`). */
export type ClarificationState =
  | { readonly tag: 'idle'; readonly error: null }
  | { readonly tag: 'submitting'; readonly error: null }
  | { readonly tag: 'submitted'; readonly error: null }
  | { readonly tag: 'error'; readonly error: unknown }

export type ClarificationEvent =
  | { readonly type: 'SUBMIT' }
  | { readonly type: 'SUCCEED' }
  | { readonly type: 'FAIL'; readonly error: unknown }
  | { readonly type: 'RESET' }

export const clarificationMachine = defineMachine<ClarificationState, ClarificationEvent>({
  name: 'roadmapClarification',
  transitions: {
    idle: { SUBMIT: ['submitting'] },
    submitting: { SUCCEED: ['submitted'], FAIL: ['error'] },
    submitted: { RESET: ['idle'] },
    error: { SUBMIT: ['submitting'], RESET: ['idle'] },
  },
  reduce(state, event) {
    switch (event.type) {
      case 'SUBMIT':
        return { tag: 'submitting', error: null }
      case 'SUCCEED':
        return { tag: 'submitted', error: null }
      case 'FAIL':
        return { tag: 'error', error: event.error }
      case 'RESET':
        return { tag: 'idle', error: null }
      default:
        return state
    }
  },
})

/** Explicit state machine for one milestone progress mutation (CAS `expectedStateVersion`). */
export type MilestoneProgressState =
  | { readonly tag: 'idle'; readonly milestoneId: null; readonly error: null }
  | { readonly tag: 'saving'; readonly milestoneId: string; readonly error: null }
  | { readonly tag: 'conflict'; readonly milestoneId: string; readonly error: unknown }
  | { readonly tag: 'error'; readonly milestoneId: string; readonly error: unknown }

export type MilestoneProgressEvent =
  | { readonly type: 'TOGGLE'; readonly milestoneId: string }
  | { readonly type: 'SUCCEED' }
  | { readonly type: 'CONFLICT'; readonly error: unknown }
  | { readonly type: 'FAIL'; readonly error: unknown }
  | { readonly type: 'CLEAR' }

export const milestoneProgressMachine = defineMachine<MilestoneProgressState, MilestoneProgressEvent>({
  name: 'roadmapMilestoneProgress',
  transitions: {
    idle: { TOGGLE: ['saving'] },
    saving: { SUCCEED: ['idle'], CONFLICT: ['conflict'], FAIL: ['error'] },
    conflict: { TOGGLE: ['saving'], CLEAR: ['idle'] },
    error: { TOGGLE: ['saving'], CLEAR: ['idle'] },
  },
  reduce(state, event) {
    switch (event.type) {
      case 'TOGGLE':
        return { tag: 'saving', milestoneId: event.milestoneId, error: null }
      case 'SUCCEED':
      case 'CLEAR':
        return { tag: 'idle', milestoneId: null, error: null }
      case 'CONFLICT':
        return { tag: 'conflict', milestoneId: state.milestoneId ?? '', error: event.error }
      case 'FAIL':
        return { tag: 'error', milestoneId: state.milestoneId ?? '', error: event.error }
      default:
        return state
    }
  },
})
