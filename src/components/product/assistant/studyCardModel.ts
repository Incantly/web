import type { AiJobEvent, AiStudyTool } from '../../../lib/api/ai'
import type { Artifact, ArtifactClarificationQuestion } from '../../../lib/api/artifacts'
import type { RoadmapContent } from '../../../lib/api/roadmaps'

/** The study artifacts the chat agent can start (`create_roadmap`, `create_flashcards`, `create_quiz`). */
export type StudyArtifactType = 'ROADMAP' | 'FLASHCARD_DECK' | 'QUIZ'

/** One `ARTIFACT_CREATED` job event: an artifact the assistant started in this reply. */
export type CreatedArtifact = { artifactId: string; artifactType: StudyArtifactType; spaceId: string | null; title: string }

/** The event's data as a created artifact, or null when it is not one (or is malformed). */
export function readArtifactCreated(event: Pick<AiJobEvent, 'type' | 'data'>): CreatedArtifact | null {
  if (event.type !== 'ARTIFACT_CREATED') return null
  const data = event.data ?? {}
  const { artifactId, artifactType, spaceId, title } = data as Record<string, unknown>
  if (typeof artifactId !== 'string' || !artifactId) return null
  if (artifactType !== 'ROADMAP' && artifactType !== 'FLASHCARD_DECK' && artifactType !== 'QUIZ') return null
  return {
    artifactId,
    artifactType,
    spaceId: typeof spaceId === 'string' && spaceId ? spaceId : null,
    title:
      typeof title === 'string' && title.trim()
        ? title.trim()
        : artifactType === 'ROADMAP'
          ? 'Roadmap'
          : artifactType === 'QUIZ'
            ? 'Quiz'
            : 'Flashcards',
  }
}

/** Folds job events into the reply's created artifacts, once each, in the order they arrived. */
export function createdArtifacts(list: readonly CreatedArtifact[] | undefined, event: Pick<AiJobEvent, 'type' | 'data'>): CreatedArtifact[] | undefined {
  const created = readArtifactCreated(event)
  if (!created) return list as CreatedArtifact[] | undefined
  const current = list ?? []
  return current.some((item) => item.artifactId === created.artifactId) ? (current as CreatedArtifact[]) : [...current, created]
}

/** Where a card stands: being made, waiting on the learner's answers, ready to open, stopped, or deleted. */
export type StudyCardStatus = 'making' | 'needs_answers' | 'ready' | 'failed' | 'missing'

/** The card's status from the artifact (`GET /v1/artifacts/{id}`): its own status, then its latest generation. */
export function studyCardStatus(artifact: Pick<Artifact, 'status' | 'latestGeneration'> | null | undefined, missing = false): StudyCardStatus {
  if (missing) return 'missing'
  if (!artifact) return 'making'
  if (artifact.status === 'READY' || artifact.status === 'ARCHIVED') return 'ready'
  if (artifact.status === 'FAILED') return 'failed'
  const state = artifact.latestGeneration?.state
  if (state === 'AWAITING_CLARIFICATION') return 'needs_answers'
  if (state === 'FAILED' || state === 'CANCELED' || state === 'EXPIRED') return 'failed'
  return 'making'
}

/** Only a card still being made is polled: waiting on answers, ready and stopped cards change only when the learner acts. */
export function studyCardPolls(status: StudyCardStatus) {
  return status === 'making'
}

/** The status pill's words. */
export function studyCardStatusLabel(status: StudyCardStatus, type: StudyArtifactType): string {
  switch (status) {
    case 'making': return type === 'ROADMAP' ? 'Making your roadmap…' : type === 'QUIZ' ? 'Making your quiz…' : 'Making your cards…'
    case 'needs_answers': return 'Needs your answers'
    case 'ready': return 'Ready'
    case 'failed': return 'Didn’t finish'
    case 'missing': return 'Deleted'
  }
}

/** How one clarification question is answered: tap a chip (a few options), pick from a list (many), or type. */
export function answerControl(question: Pick<ArtifactClarificationQuestion, 'options'> & { id?: string }): 'chips' | 'select' | 'text' | 'hours' {
  const count = question.options?.length ?? 0
  // The server takes weekly hours as a plain number ("4", "2.5"), never "4 hours".
  if (count === 0 && question.id && /hours/.test(question.id)) return 'hours'
  if (count === 0) return 'text'
  return count <= 4 ? 'chips' : 'select'
}

/** A typed hours answer reduced to the number the server accepts: digits and one dot, at most 168. */
export function hoursAnswer(raw: string): string {
  const match = /\d+(?:\.\d*)?|\.\d+/.exec(raw)
  if (!match) return ''
  const value = Number(match[0])
  return Number.isFinite(value) ? String(Math.min(168, value)).replace(/\.0+$/, '') : ''
}

/** True once every required question (all are, unless marked `required: false`) has a non-blank answer. */
export function clarificationReady(questions: readonly ArtifactClarificationQuestion[], answers: Readonly<Record<string, string>>) {
  return questions.length > 0 && questions.every((question) => question.required === false || Boolean(answers[question.id]?.trim()))
}

/** The roadmap's milestones as the card's step list: the first `max`, and how many more there are. */
export function roadmapSteps(roadmap: Pick<RoadmapContent, 'milestones'>, max = 5): { steps: { id: string; title: string; detail: string | null }[]; more: number } {
  const steps = roadmap.milestones.slice(0, max).map((milestone) => ({
    id: milestone.id,
    title: milestone.title,
    detail: milestone.effortHours > 0 ? `${milestone.effortHours.toLocaleString()} h` : null,
  }))
  return { steps, more: Math.max(0, roadmap.milestones.length - max) }
}

/** "12 cards" from the deck's current version, or null before it has one. */
export function deckCountLabel(artifact: Pick<Artifact, 'currentVersion'> | null | undefined): string | null {
  const count = artifact?.currentVersion?.itemCount
  if (typeof count !== 'number') return null
  return `${count.toLocaleString()} ${count === 1 ? 'card' : 'cards'}`
}

/** The artifact's Space id. The generated schema types it as an empty record; the wire carries a string or null. */
export function artifactSpaceId(artifact: Pick<Artifact, 'spaceId'> | null | undefined, fallback: string | null): string | null {
  if (!artifact) return fallback
  const value = artifact.spaceId as unknown
  return typeof value === 'string' && value ? value : null
}

/** "Save to" choices: no Space, then each ACTIVE Space; a current Space no longer active stays listed so the value shows. */
export function saveToOptions(spaces: readonly { id: string; name: string; status: string }[], current: string | null): { value: string; label: string }[] {
  const options = [{ value: '', label: 'No Space' }, ...spaces.filter((space) => space.status === 'ACTIVE').map((space) => ({ value: space.id, label: space.name || 'Untitled Space' }))]
  if (current && !options.some((option) => option.value === current)) options.push({ value: current, label: spaces.find((space) => space.id === current)?.name || 'Current Space' })
  return options
}

/** The study tools a learner can add to a chat message as a chip. */
export type StudyTool = AiStudyTool

export const studyChips: readonly { tool: StudyTool; label: string; icon: 'board' | 'card' | 'checkCircle'; placeholder: string }[] = [
  { tool: 'ROADMAP', label: 'Roadmap', icon: 'board', placeholder: 'Add a goal (optional)…' },
  { tool: 'FLASHCARDS', label: 'Flashcards', icon: 'card', placeholder: 'Add a goal (optional)…' },
  { tool: 'QUIZ', label: 'Quiz', icon: 'checkCircle', placeholder: 'Add a topic or focus (optional)…' },
]

/** Study chips work only where the study tools do: with a note in scope. */
export function studyChipsAvailable(scopeKind: string | undefined): boolean {
  return scopeKind === 'NOTE'
}

/** What is sent: the typed goal, or a plain default when the box is empty. */
export function studyToolText(tool: StudyTool, typed: string): string {
  const text = typed.trim()
  if (text) return text
  if (tool === 'ROADMAP') return 'Make a roadmap'
  if (tool === 'QUIZ') return 'Make a quiz from this note'
  return 'Make flashcards from this note'
}

/** A chip can send with an empty box; otherwise the usual minimum length applies. */
export function canSendWithChip(tool: StudyTool | null, typed: string, min: number): boolean {
  const length = typed.trim().length
  return tool ? length === 0 || length >= min : length >= min
}

export function studyChipLabel(tool: StudyTool): string {
  return studyChips.find((chip) => chip.tool === tool)?.label ?? tool
}
