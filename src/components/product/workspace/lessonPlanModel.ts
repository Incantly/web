import type { GenerationState } from '../../../lib/api/artifacts'
import type {
  ActivityKind,
  AssessmentKind,
  LearnerLevel,
  LessonPlanPreferencesInput,
} from '../../../lib/api/lessonPlans'
import { defineMachine } from '../../../lib/state-machine'

export const LESSON_COUNT_MIN = 1
export const LESSON_COUNT_MAX = 24
export const LESSON_TOTAL_MINUTES_MIN = 10
export const LESSON_TOTAL_MINUTES_MAX = 4320
export const LESSON_OBJECTIVES_MAX = 12

export const LEARNER_LEVELS: { value: LearnerLevel; label: string }[] = [
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
]

export const ACTIVITY_KINDS: { value: ActivityKind; label: string }[] = [
  { value: 'LECTURE', label: 'Lecture' },
  { value: 'READING', label: 'Reading' },
  { value: 'DISCUSSION', label: 'Discussion' },
  { value: 'EXERCISE', label: 'Exercise' },
  { value: 'GROUP_WORK', label: 'Group work' },
  { value: 'DEMONSTRATION', label: 'Demonstration' },
  { value: 'PROJECT', label: 'Project' },
  { value: 'REFLECTION', label: 'Reflection' },
  { value: 'QUIZ', label: 'Quiz' },
]

export const ASSESSMENT_KINDS: { value: AssessmentKind; label: string }[] = [
  { value: 'QUIZ', label: 'Quiz' },
  { value: 'EXERCISE', label: 'Exercise' },
  { value: 'PROJECT', label: 'Project' },
  { value: 'DISCUSSION', label: 'Discussion' },
  { value: 'SELF_CHECK', label: 'Self-check' },
]

export type LessonPlanPreferencesForm = {
  title: string
  language: string
  learnerLevel: LearnerLevel
  objectivesText: string
  sizingMode: 'lessons' | 'minutes'
  lessonCount: number
  totalMinutes: number
  lessonsPerWeek: number
  activityPreferences: ActivityKind[]
  assessmentPerLesson: boolean
  assessmentKinds: AssessmentKind[]
}

export const DEFAULT_LESSON_PLAN_PREFERENCES: LessonPlanPreferencesForm = {
  title: '',
  language: 'en',
  learnerLevel: 'BEGINNER',
  objectivesText: '',
  sizingMode: 'lessons',
  lessonCount: 3,
  totalMinutes: 135,
  lessonsPerWeek: 2,
  activityPreferences: ['LECTURE', 'EXERCISE'],
  assessmentPerLesson: true,
  assessmentKinds: ['SELF_CHECK'],
}

export function parseObjectives(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, LESSON_OBJECTIVES_MAX)
}

export function lessonPlanFormError(form: LessonPlanPreferencesForm): string | null {
  const objectives = parseObjectives(form.objectivesText)
  if (objectives.length === 0) return 'Add at least one learning objective (one per line).'
  if (form.sizingMode === 'lessons') {
    if (!Number.isFinite(form.lessonCount) || form.lessonCount < LESSON_COUNT_MIN || form.lessonCount > LESSON_COUNT_MAX) {
      return `Lesson count must be between ${LESSON_COUNT_MIN} and ${LESSON_COUNT_MAX}.`
    }
  } else if (!Number.isFinite(form.totalMinutes) || form.totalMinutes < LESSON_TOTAL_MINUTES_MIN || form.totalMinutes > LESSON_TOTAL_MINUTES_MAX) {
    return `Total minutes must be between ${LESSON_TOTAL_MINUTES_MIN} and ${LESSON_TOTAL_MINUTES_MAX}.`
  }
  return null
}

export function buildLessonPlanPreferences(form: LessonPlanPreferencesForm): LessonPlanPreferencesInput {
  const title = form.title.trim().slice(0, 160)
  const language = form.language.trim() || 'en'
  const objectives = parseObjectives(form.objectivesText)
  const lessonsPerWeek = Math.min(7, Math.max(1, Math.round(form.lessonsPerWeek) || 2))
  return {
    ...(title ? { title } : {}),
    language,
    learnerLevel: form.learnerLevel,
    objectives,
    ...(form.sizingMode === 'lessons'
      ? { lessonCount: Math.min(LESSON_COUNT_MAX, Math.max(LESSON_COUNT_MIN, Math.round(form.lessonCount) || 1)) }
      : { totalMinutes: Math.min(LESSON_TOTAL_MINUTES_MAX, Math.max(LESSON_TOTAL_MINUTES_MIN, Math.round(form.totalMinutes) || 45)) }),
    lessonsPerWeek,
    ...(form.activityPreferences.length > 0 ? { activityPreferences: [...new Set(form.activityPreferences)] } : {}),
    assessment: {
      perLesson: form.assessmentPerLesson,
      kinds: [...new Set(form.assessmentKinds)],
    },
  }
}

export function lessonPlanGenerationOutcome(
  state: GenerationState,
): 'pending' | 'ready' | 'failed' | 'canceled' {
  if (state === 'COMPLETED') return 'ready'
  if (state === 'CANCELED') return 'canceled'
  if (state === 'FAILED' || state === 'EXPIRED' || state === 'AWAITING_CLARIFICATION') return 'failed'
  return 'pending'
}

export function activityKindLabel(kind: ActivityKind): string {
  return ACTIVITY_KINDS.find((entry) => entry.value === kind)?.label ?? kind.replaceAll('_', ' ')
}

export function assessmentKindLabel(kind: AssessmentKind): string {
  return ASSESSMENT_KINDS.find((entry) => entry.value === kind)?.label ?? kind.replaceAll('_', ' ')
}

export type LessonRegenTarget = { lessonId: string; activityId?: string; label: string }

/** Explicit state machine for confirming and running a lesson or activity regeneration. */
export type LessonRegenState =
  | { readonly tag: 'idle'; readonly target: null; readonly error: null }
  | { readonly tag: 'confirming'; readonly target: LessonRegenTarget; readonly error: null }
  | { readonly tag: 'working'; readonly target: LessonRegenTarget; readonly error: null }
  | { readonly tag: 'failed'; readonly target: LessonRegenTarget | null; readonly error: unknown }

export type LessonRegenEvent =
  | { readonly type: 'REQUEST'; readonly target: LessonRegenTarget }
  | { readonly type: 'CANCEL' }
  | { readonly type: 'CONFIRM' }
  | { readonly type: 'SUCCEED' }
  | { readonly type: 'FAIL'; readonly error: unknown }

export const lessonRegenMachine = defineMachine<LessonRegenState, LessonRegenEvent>({
  name: 'lessonPlanRegen',
  transitions: {
    idle: { REQUEST: ['confirming'] },
    confirming: { CANCEL: ['idle'], CONFIRM: ['working'] },
    working: { SUCCEED: ['idle'], FAIL: ['failed'] },
    failed: { REQUEST: ['confirming'], CANCEL: ['idle'] },
  },
  reduce(state, event) {
    switch (event.type) {
      case 'REQUEST':
        return { tag: 'confirming', target: event.target, error: null }
      case 'CANCEL':
      case 'SUCCEED':
        return { tag: 'idle', target: null, error: null }
      case 'CONFIRM':
        if (state.tag !== 'confirming') return state
        return { tag: 'working', target: state.target, error: null }
      case 'FAIL':
        return { tag: 'failed', target: state.tag === 'working' ? state.target : null, error: event.error }
      default:
        return state
    }
  },
})
