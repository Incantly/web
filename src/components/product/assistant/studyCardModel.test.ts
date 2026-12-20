import { describe, expect, it } from 'vitest'
import { activitySteps } from './aiModel'
import {
  answerControl,
  hoursAnswer,
  artifactSpaceId,
  clarificationReady,
  createdArtifacts,
  deckCountLabel,
  readArtifactCreated,
  roadmapSteps,
  saveToOptions,
  studyCardPolls,
  studyCardStatus,
  studyCardStatusLabel,
  canSendWithChip,
  studyChipLabel,
  studyChips,
  studyChipsAvailable,
  studyToolText,
} from './studyCardModel'

const created = (data: Record<string, unknown>) => ({ type: 'ARTIFACT_CREATED' as const, data })

describe('readArtifactCreated', () => {
  it('reads a roadmap event', () => {
    expect(readArtifactCreated(created({ artifactId: 'a1', artifactType: 'ROADMAP', spaceId: 's1', title: ' Genetics ' })))
      .toEqual({ artifactId: 'a1', artifactType: 'ROADMAP', spaceId: 's1', title: 'Genetics' })
  })

  it('reads a deck with no Space and no title', () => {
    expect(readArtifactCreated(created({ artifactId: 'd1', artifactType: 'FLASHCARD_DECK', spaceId: null, title: '' })))
      .toEqual({ artifactId: 'd1', artifactType: 'FLASHCARD_DECK', spaceId: null, title: 'Flashcards' })
  })

  it('ignores other events and malformed data', () => {
    expect(readArtifactCreated({ type: 'TOOL_STARTED', data: { artifactId: 'a1', artifactType: 'ROADMAP' } })).toBeNull()
    expect(readArtifactCreated(created({ artifactType: 'ROADMAP' }))).toBeNull()
    expect(readArtifactCreated(created({ artifactId: 'q1', artifactType: 'QUIZ' }))).toBeNull()
    expect(readArtifactCreated({ type: 'ARTIFACT_CREATED', data: undefined } as never)).toBeNull()
  })
})

describe('createdArtifacts', () => {
  it('adds each artifact once, in arrival order, and leaves the list alone for other events', () => {
    const events = [
      { type: 'TOOL_STARTED' as const, data: {} },
      created({ artifactId: 'a1', artifactType: 'ROADMAP', spaceId: null, title: 'One' }),
      created({ artifactId: 'a1', artifactType: 'ROADMAP', spaceId: null, title: 'One again' }),
      created({ artifactId: 'd1', artifactType: 'FLASHCARD_DECK', spaceId: 's1', title: 'Two' }),
    ]
    const list = events.reduce(createdArtifacts, undefined)
    expect(list?.map((item) => [item.artifactId, item.title])).toEqual([['a1', 'One'], ['d1', 'Two']])
    expect([{ type: 'STEP_STARTED' as const, data: {} }].reduce(createdArtifacts, undefined)).toBeUndefined()
  })
})

describe('the create tools in the step list', () => {
  it('has plain words for create_roadmap and create_flashcards', () => {
    const started = activitySteps([], { type: 'TOOL_STARTED', data: { callId: 'c1', tool: 'create_roadmap' } })
    expect(started[0].label).toBe('Starting your roadmap')
    const done = activitySteps(started, { type: 'TOOL_FINISHED', data: { callId: 'c1', tool: 'create_roadmap', outcome: 'ok' } })
    expect(done[0]).toMatchObject({ state: 'done', label: 'Started your roadmap' })
    expect(activitySteps([], { type: 'TOOL_STARTED', data: { callId: 'c2', tool: 'create_flashcards' } })[0].label).toBe('Starting your flashcards')
  })
})

describe('studyCardStatus', () => {
  const generation = (state: string) => ({ id: 'g1', mode: 'CREATE' as const, state: state as never })

  it('reads the artifact status first, then its latest generation', () => {
    expect(studyCardStatus(null)).toBe('making')
    expect(studyCardStatus({ status: 'READY' })).toBe('ready')
    expect(studyCardStatus({ status: 'ARCHIVED' })).toBe('ready')
    expect(studyCardStatus({ status: 'FAILED' })).toBe('failed')
    expect(studyCardStatus({ status: 'GENERATING', latestGeneration: generation('GENERATING') })).toBe('making')
    expect(studyCardStatus({ status: 'GENERATING', latestGeneration: generation('AWAITING_CLARIFICATION') })).toBe('needs_answers')
    expect(studyCardStatus({ status: 'GENERATING', latestGeneration: generation('CANCELED') })).toBe('failed')
    expect(studyCardStatus({ status: 'GENERATING', latestGeneration: null })).toBe('making')
    expect(studyCardStatus({ status: 'READY' }, true)).toBe('missing')
  })

  it('polls only while being made', () => {
    expect(studyCardPolls('making')).toBe(true)
    for (const status of ['needs_answers', 'ready', 'failed', 'missing'] as const) expect(studyCardPolls(status)).toBe(false)
  })

  it('labels each status', () => {
    expect(studyCardStatusLabel('making', 'ROADMAP')).toBe('Making your roadmap…')
    expect(studyCardStatusLabel('making', 'FLASHCARD_DECK')).toBe('Making your cards…')
    expect(studyCardStatusLabel('needs_answers', 'ROADMAP')).toBe('Needs your answers')
    expect(studyCardStatusLabel('ready', 'FLASHCARD_DECK')).toBe('Ready')
  })
})

describe('clarification answers', () => {
  it('picks chips for a few options, a list for many, a text box for none', () => {
    expect(answerControl({ options: ['a', 'b'] })).toBe('chips')
    expect(answerControl({ options: ['a', 'b', 'c', 'd', 'e'] })).toBe('select')
    expect(answerControl({})).toBe('text')
    expect(answerControl({ options: [] })).toBe('text')
    expect(answerControl({ id: 'hours_per_week' })).toBe('hours')
  })

  it('keeps only the number of an hours answer', () => {
    expect(hoursAnswer('4 hours')).toBe('4')
    expect(hoursAnswer('2.5')).toBe('2.5')
    expect(hoursAnswer('about 3h a week')).toBe('3')
    expect(hoursAnswer('lots')).toBe('')
    expect(hoursAnswer('500')).toBe('168')
  })

  it('is ready once every required question has a non-blank answer', () => {
    const questions = [{ id: 'q1', prompt: 'Level?' }, { id: 'q2', prompt: 'Hours?', required: true }, { id: 'q3', prompt: 'Extra?', required: false }]
    expect(clarificationReady(questions, { q1: 'Beginner' })).toBe(false)
    expect(clarificationReady(questions, { q1: 'Beginner', q2: '  ' })).toBe(false)
    expect(clarificationReady(questions, { q1: 'Beginner', q2: '5' })).toBe(true)
    expect(clarificationReady([], {})).toBe(false)
  })
})

describe('roadmapSteps', () => {
  const milestone = (id: string, effortHours: number) => ({ id, title: `Step ${id}`, conceptIds: [], effortHours, checkpoints: [], completionEvidence: '', evidenceIds: [], schedule: null })

  it('shows the first milestones with their hours and counts the rest', () => {
    const { steps, more } = roadmapSteps({ milestones: ['1', '2', '3', '4', '5', '6', '7'].map((id) => milestone(id, Number(id))) })
    expect(steps).toHaveLength(5)
    expect(steps[0]).toEqual({ id: '1', title: 'Step 1', detail: '1 h' })
    expect(more).toBe(2)
  })

  it('drops the hours when there are none', () => {
    expect(roadmapSteps({ milestones: [milestone('1', 0)] })).toEqual({ steps: [{ id: '1', title: 'Step 1', detail: null }], more: 0 })
  })
})

describe('deckCountLabel', () => {
  const version = (itemCount: number) => ({ id: 'v1', versionNumber: 1, itemCount, explanationsReady: true, createdAt: '' })
  it('counts the current version’s cards', () => {
    expect(deckCountLabel({ currentVersion: version(12) })).toBe('12 cards')
    expect(deckCountLabel({ currentVersion: version(1) })).toBe('1 card')
    expect(deckCountLabel({ currentVersion: null })).toBeNull()
    expect(deckCountLabel(null)).toBeNull()
  })
})

describe('Save to', () => {
  const spaces = [{ id: 's1', name: 'Biology', status: 'ACTIVE' }, { id: 's2', name: 'Old', status: 'ARCHIVED' }, { id: 's3', name: '', status: 'ACTIVE' }]

  it('reads the artifact’s Space, falling back to the event’s before it loads', () => {
    expect(artifactSpaceId(null, 's1')).toBe('s1')
    expect(artifactSpaceId({ spaceId: 's3' as never }, 's1')).toBe('s3')
    expect(artifactSpaceId({ spaceId: null }, 's1')).toBeNull()
  })

  it('offers no Space and the active Spaces, keeping a current inactive one', () => {
    expect(saveToOptions(spaces, 's1')).toEqual([{ value: '', label: 'No Space' }, { value: 's1', label: 'Biology' }, { value: 's3', label: 'Untitled Space' }])
    expect(saveToOptions(spaces, 's2').at(-1)).toEqual({ value: 's2', label: 'Old' })
    expect(saveToOptions(spaces, 'gone').at(-1)).toEqual({ value: 'gone', label: 'Current Space' })
  })
})

describe('study chips', () => {
  it('offers a roadmap and a flashcards chip with the goal placeholder', () => {
    expect(studyChips.map((chip) => chip.label)).toEqual(['Roadmap', 'Flashcards'])
    expect(studyChips.every((chip) => chip.placeholder === 'Add a goal (optional)…')).toBe(true)
    expect(studyChipLabel('FLASHCARDS')).toBe('Flashcards')
  })

  it('shows only in note scope', () => {
    expect(studyChipsAvailable('NOTE')).toBe(true)
    for (const kind of ['SPACE', 'LIBRARY', 'SELECTED_SOURCES', undefined]) expect(studyChipsAvailable(kind)).toBe(false)
  })

  it('sends the typed goal, or a plain default when empty', () => {
    expect(studyToolText('ROADMAP', '  learn Rust ')).toBe('learn Rust')
    expect(studyToolText('ROADMAP', '')).toBe('Make a roadmap')
    expect(studyToolText('FLASHCARDS', '  ')).toBe('Make flashcards from this note')
  })

  it('lets a chip send an empty box, but not a too-short goal', () => {
    expect(canSendWithChip('ROADMAP', '', 3)).toBe(true)
    expect(canSendWithChip('ROADMAP', 'ab', 3)).toBe(false)
    expect(canSendWithChip('ROADMAP', 'abc', 3)).toBe(true)
    expect(canSendWithChip(null, '', 3)).toBe(false)
    expect(canSendWithChip(null, 'abc', 3)).toBe(true)
  })
})
