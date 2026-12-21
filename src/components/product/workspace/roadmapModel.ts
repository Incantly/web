import type { GenerationState } from '../../../lib/api/artifacts'
import type {
  MilestoneStatus,
  RoadmapContent,
  RoadmapLesson,
  RoadmapLevel,
  RoadmapMilestone,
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

export const ROADMAP_LESSON_POLL_MS = 2500

export type PathDot = 'done' | 'current' | 'todo'
export type PathRow = { id: string; title: string; hours: number; dot: PathDot; toRead: number; selected: boolean }

/** The first step not yet done, or null when every step is done (or there are none). */
export function currentMilestoneId(roadmap: RoadmapContent): string | null {
  const byId = milestoneProgressMap(roadmap)
  return roadmap.milestones.find((m) => byId[m.id]?.status !== 'DONE')?.id ?? null
}

/** What the learner should read for a step: the lesson's readings once it is ready, else the step's checkpoints. */
export function toReadItems(milestone: RoadmapMilestone, lesson: RoadmapLesson | null): string[] {
  if (lesson?.status === 'READY') {
    return lesson.readings.map((r) => (r.pages ? `${r.title} (${r.pages})` : r.title))
  }
  return milestone.checkpoints
}

export type PathSectionState = 'done' | 'current' | 'upcoming'
export type PathNodeKind = 'lesson' | 'cards' | 'finish'
/** One round button on the winding path. `shift` is its sideways place, in node widths (-1.4 … 1.4). */
export type PathNode = { key: string; kind: PathNodeKind; label: string; hint: string; shift: number }
/** One step of the roadmap drawn as a section: a banner, then its buttons. */
export type PathSection = { id: string; number: number; title: string; hours: number; toRead: number; state: PathSectionState; nodes: PathNode[] }

/** The sideways pattern the path winds through, repeating. */
const PATH_WIND = [0, -0.9, -1.4, -0.9, 0, 0.9, 1.4, 0.9] as const

export function pathShift(index: number): number {
  return PATH_WIND[((index % PATH_WIND.length) + PATH_WIND.length) % PATH_WIND.length]
}

const NODE_COPY: Record<PathNodeKind, { label: string; hint: string }> = {
  lesson: { label: 'Lesson', hint: 'Read the lesson for this step: the short version, key points and top 10 topics.' },
  cards: { label: 'Flashcards', hint: 'Make cards for just this step and practise them.' },
  finish: { label: 'Check off', hint: 'Mark this step done when you know it.' },
}
const NODE_KINDS: readonly PathNodeKind[] = ['lesson', 'cards', 'finish']

/**
 * The roadmap as a winding path: each step is a section with a lesson, a
 * flashcards and a check-off button. Done steps come first, then the current
 * one, then the rest. The wind runs on across sections so the path never jumps.
 */
export function pathSections(roadmap: RoadmapContent): PathSection[] {
  const byId = milestoneProgressMap(roadmap)
  const current = currentMilestoneId(roadmap)
  let index = 0
  return roadmap.milestones.map((m, i) => ({
    id: m.id,
    number: i + 1,
    title: m.title,
    hours: m.effortHours,
    toRead: m.checkpoints.length,
    state: byId[m.id]?.status === 'DONE' ? 'done' : m.id === current ? 'current' : 'upcoming',
    nodes: NODE_KINDS.map((kind) => ({ key: `${m.id}:${kind}`, kind, ...NODE_COPY[kind], shift: pathShift(index++) })),
  }))
}

/** The first step after the current one: shown as "Up next" with a Jump here button. */
export function upNextSectionId(sections: readonly PathSection[]): string | null {
  const at = sections.findIndex((s) => s.state === 'current')
  if (at < 0) return null
  return sections.slice(at + 1).find((s) => s.state === 'upcoming')?.id ?? null
}

export function sectionEyebrow(section: Pick<PathSection, 'number' | 'hours'>, total: number): string {
  return `Step ${section.number} of ${total} · ${section.hours}h`
}

/** One row of the left-hand path, in roadmap order. `lessons` holds only the lessons already loaded. */
export function buildPathRows(
  roadmap: RoadmapContent,
  selectedId: string | null,
  lessons: Record<string, RoadmapLesson | null> = {},
): PathRow[] {
  const byId = milestoneProgressMap(roadmap)
  const current = currentMilestoneId(roadmap)
  return roadmap.milestones.map((m) => ({
    id: m.id,
    title: m.title,
    hours: m.effortHours,
    dot: byId[m.id]?.status === 'DONE' ? 'done' : m.id === current ? 'current' : 'todo',
    toRead: toReadItems(m, lessons[m.id] ?? null).length,
    selected: m.id === selectedId,
  }))
}

/** The step open on first load: the current one, else the last. Falls back when `picked` no longer exists. */
export function selectMilestoneId(roadmap: RoadmapContent, picked: string | null): string | null {
  if (picked && roadmap.milestones.some((m) => m.id === picked)) return picked
  return currentMilestoneId(roadmap) ?? roadmap.milestones.at(-1)?.id ?? null
}

export function roadmapProgressLabel(done: number, total: number): string {
  return `${done} of ${total} done`
}

export function toReadLabel(count: number): string {
  return `${count} to read`
}

export type LessonPhase = 'loading' | 'making' | 'ready' | 'failed'

export function lessonPhase(lesson: RoadmapLesson | null): LessonPhase {
  if (!lesson) return 'loading'
  if (lesson.status === 'READY') return 'ready'
  if (lesson.status === 'FAILED') return 'failed'
  return 'making'
}

/** Poll while the lesson is being written (or not yet created); stop once it is ready or failed. */
export function lessonPollInterval(lesson: RoadmapLesson | null | undefined): number | false {
  return lessonPhase(lesson ?? null) === 'ready' || lessonPhase(lesson ?? null) === 'failed' ? false : ROADMAP_LESSON_POLL_MS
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
