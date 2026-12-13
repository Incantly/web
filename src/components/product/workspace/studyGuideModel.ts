import type {
  GuideDetail,
  GuideDifficulty,
  GuideKind,
  GuideOutline,
  GuidePreferencesInput,
  GuideTemplate,
  GuideTopicSelection,
} from '../../../lib/api/studyGuides'
import type { GenerationState } from '../../../lib/api/artifacts'
import { defineMachine } from '../../../lib/state-machine'

export const GUIDE_DETAIL_ORDER: readonly GuideDetail[] = ['QUICK', 'STANDARD', 'DETAILED', 'COMPREHENSIVE']

export const GUIDE_TEMPLATES: { value: GuideTemplate; label: string; help: string }[] = [
  { value: 'TOPIC_MASTERY', label: 'Topic mastery', help: 'Deep concepts, comparisons, examples, and practice.' },
  { value: 'EXAM_PREPARATION', label: 'Exam prep', help: 'Procedures, misconceptions, practice, and checklist.' },
  { value: 'QUICK_REVISION', label: 'Quick revision', help: 'Concise explanations, key terms, and memory aids.' },
  { value: 'LECTURE_COMPANION', label: 'Lecture companion', help: 'Structured explanations, examples, and further study.' },
  { value: 'RESEARCH_SYNTHESIS', label: 'Research synthesis', help: 'Methods, comparisons, and limitations.' },
  { value: 'CUSTOM', label: 'Custom', help: 'Pick your own block types (objectives + explanations included).' },
]

export const GUIDE_DETAILS: { value: GuideDetail; label: string; help: string }[] = [
  { value: 'QUICK', label: 'Quick', help: 'Up to 3 topics, compact sections.' },
  { value: 'STANDARD', label: 'Standard', help: 'Up to 6 topics, balanced depth.' },
  { value: 'DETAILED', label: 'Detailed', help: 'Up to 10 topics; reviews outline above 6 topics.' },
  { value: 'COMPREHENSIVE', label: 'Comprehensive', help: 'Up to 16 topics; always reviews outline first.' },
]

export const GUIDE_DIFFICULTIES: { value: GuideDifficulty; label: string }[] = [
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
]

export const GUIDE_BLOCK_KINDS: { value: GuideKind; label: string; required?: boolean }[] = [
  { value: 'OBJECTIVES', label: 'Objectives', required: true },
  { value: 'EXPLANATIONS', label: 'Explanations', required: true },
  { value: 'KEY_TERMS', label: 'Key terms' },
  { value: 'EXAMPLES', label: 'Examples' },
  { value: 'MISCONCEPTIONS', label: 'Misconceptions' },
  { value: 'PRACTICE', label: 'Practice' },
  { value: 'MEMORY_AIDS', label: 'Memory aids' },
  { value: 'COMPARISON', label: 'Comparison' },
  { value: 'PROCEDURES', label: 'Procedures' },
  { value: 'PREREQUISITES', label: 'Prerequisites' },
  { value: 'METHODS', label: 'Methods' },
  { value: 'LIMITATIONS', label: 'Limitations' },
  { value: 'REVISION_CHECKLIST', label: 'Revision checklist' },
  { value: 'FURTHER_STUDY', label: 'Further study' },
]

export const GUIDE_SECTION_REGEN_MAX = 8

export type GuidePreferencesForm = {
  title: string
  topic: string
  purpose: string
  language: string
  template: GuideTemplate
  detail: GuideDetail
  difficulty: GuideDifficulty
  customSections: GuideKind[]
}

export const DEFAULT_GUIDE_PREFERENCES: GuidePreferencesForm = {
  title: '',
  topic: '',
  purpose: '',
  language: 'en',
  template: 'TOPIC_MASTERY',
  detail: 'STANDARD',
  difficulty: 'INTERMEDIATE',
  customSections: ['OBJECTIVES', 'EXPLANATIONS', 'KEY_TERMS', 'EXAMPLES'],
}

export function allowedTopicDepths(maxDetail: GuideDetail): GuideDetail[] {
  const maxIndex = GUIDE_DETAIL_ORDER.indexOf(maxDetail)
  return GUIDE_DETAIL_ORDER.slice(0, Math.max(1, maxIndex + 1))
}

export function buildGuidePreferences(form: GuidePreferencesForm): GuidePreferencesInput {
  const title = form.title.trim().slice(0, 200)
  const topic = form.topic.trim().slice(0, 200)
  const purpose = form.purpose.trim().slice(0, 200)
  const language = form.language.trim() || 'en'
  const custom = form.template === 'CUSTOM'
    ? Array.from(new Set<GuideKind>(['OBJECTIVES', 'EXPLANATIONS', ...form.customSections])).slice(0, 8)
    : undefined
  return {
    ...(title ? { title } : {}),
    ...(topic ? { topic } : {}),
    ...(purpose ? { purpose } : {}),
    language,
    template: form.template,
    detail: form.detail,
    difficulty: form.difficulty,
    ...(custom ? { customSections: custom } : {}),
  }
}

export function guideGenerationOutcome(
  state: GenerationState,
): 'pending' | 'awaiting_outline' | 'ready' | 'failed' | 'canceled' {
  if (state === 'COMPLETED') return 'ready'
  if (state === 'AWAITING_OUTLINE_APPROVAL') return 'awaiting_outline'
  if (state === 'CANCELED') return 'canceled'
  if (state === 'FAILED' || state === 'EXPIRED' || state === 'AWAITING_CLARIFICATION') return 'failed'
  return 'pending'
}

export function moveOutlineTopic(topics: readonly GuideTopicSelection[], index: number, direction: -1 | 1): GuideTopicSelection[] {
  const target = index + direction
  if (index < 0 || index >= topics.length || target < 0 || target >= topics.length) return [...topics]
  const next = [...topics]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}

export function toggleOutlineTopic(
  selected: readonly GuideTopicSelection[],
  topicId: string,
  defaultDepth: GuideDetail,
): GuideTopicSelection[] {
  if (selected.some((item) => item.id === topicId)) {
    return selected.filter((item) => item.id !== topicId)
  }
  if (selected.length >= 16) return [...selected]
  return [...selected, { id: topicId, depth: defaultDepth }]
}

export function setOutlineTopicDepth(
  selected: readonly GuideTopicSelection[],
  topicId: string,
  depth: GuideDetail,
): GuideTopicSelection[] {
  return selected.map((item) => (item.id === topicId ? { ...item, depth } : item))
}

export function outlineEstimateCopy(outline: GuideOutline): string {
  const { min, max } = outline.estimate.readingMinutes
  const time = outline.estimate.generationTimeClass === 'LONGER' ? 'Longer generation' : 'Quick generation'
  return `${min}–${max} min read · ${time}`
}

export function guideBlockLabel(kind: GuideKind): string {
  return GUIDE_BLOCK_KINDS.find((entry) => entry.value === kind)?.label ?? kind.replaceAll('_', ' ')
}

/** Explicit state machine for outline editing + CAS submission (`AWAITING_OUTLINE_APPROVAL`). */
export type OutlineRevisionState =
  | { readonly tag: 'idle'; readonly error: null }
  | { readonly tag: 'saving'; readonly approve: boolean; readonly error: null }
  | { readonly tag: 'approved'; readonly error: null }
  | { readonly tag: 'conflict'; readonly error: unknown }
  | { readonly tag: 'error'; readonly error: unknown }

export type OutlineRevisionEvent =
  | { readonly type: 'SUBMIT'; readonly approve: boolean }
  | { readonly type: 'SAVED' }
  | { readonly type: 'APPROVED' }
  | { readonly type: 'CONFLICT'; readonly error: unknown }
  | { readonly type: 'FAIL'; readonly error: unknown }
  | { readonly type: 'RESET' }

export const outlineRevisionMachine = defineMachine<OutlineRevisionState, OutlineRevisionEvent>({
  name: 'guideOutlineRevision',
  transitions: {
    idle: { SUBMIT: ['saving'] },
    saving: { SAVED: ['idle'], APPROVED: ['approved'], CONFLICT: ['conflict'], FAIL: ['error'] },
    approved: { RESET: ['idle'] },
    conflict: { SUBMIT: ['saving'], RESET: ['idle'] },
    error: { SUBMIT: ['saving'], RESET: ['idle'] },
  },
  reduce(state, event) {
    switch (event.type) {
      case 'SUBMIT':
        return { tag: 'saving', approve: event.approve, error: null }
      case 'SAVED':
      case 'RESET':
        return { tag: 'idle', error: null }
      case 'APPROVED':
        return { tag: 'approved', error: null }
      case 'CONFLICT':
        return { tag: 'conflict', error: event.error }
      case 'FAIL':
        return { tag: 'error', error: event.error }
      default:
        return state
    }
  },
})
