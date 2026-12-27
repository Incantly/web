'use client'

import { useId } from 'react'
import { useStudyChatCard } from '@/hooks/use-study-chat-card'
import { apiErrorMessage } from '@/lib/api/errors'
import { AppIcon } from '../AppIcon'
import { Select } from '../workspace/Select'
import { buttonPrimary, buttonSecondary } from '../workspace/ui'
import { hoursAnswer, type CreatedArtifact, type StudyCardStatus } from './studyCardModel'

const pillTone: Record<StudyCardStatus, string> = {
  making: 'bg-surface text-muted',
  needs_answers: 'bg-surface text-foreground',
  ready: 'bg-surface text-accent',
  failed: 'bg-danger-surface text-danger',
  missing: 'bg-surface text-muted',
}

/** The roadmaps and flashcard decks one reply started, one card each. */
export function StudyCards({ artifacts }: { artifacts?: readonly CreatedArtifact[] }) {
  if (!artifacts?.length) return null
  return <ul className="mt-3 space-y-3" aria-label="Made in this reply">
    {artifacts.map((artifact) => <li key={artifact.artifactId}><StudyCard created={artifact} /></li>)}
  </ul>
}

/**
 * A roadmap or flashcard deck the assistant started: its status, the roadmap's questions while it
 * waits on them, its steps (or card count) once ready, Open, and the Space it is saved to.
 */
function StudyCard({ created }: { created: CreatedArtifact }) {
  const card = useStudyChatCard(created)
  const titleId = useId()
  const spaceId = useId()
  const roadmap = card.type === 'ROADMAP'
  const quiz = card.type === 'QUIZ'
  const making = card.status === 'making'
  return <article aria-labelledby={titleId} aria-busy={making} className="rounded-xl border border-strong bg-raised p-3.5">
    <div className="flex min-w-0 items-start gap-3">
      <span aria-hidden="true" className="gf-tile-icon grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-muted"><AppIcon name={roadmap ? 'board' : quiz ? 'checkCircle' : 'card'} className="size-4" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted">{roadmap ? 'Roadmap' : quiz ? 'Quiz' : 'Flashcards'}{card.countLabel ? ` · ${card.countLabel}` : ''}</p>
        <h4 id={titleId} className="break-words text-[0.9375rem] font-medium leading-6 text-foreground">{card.title}</h4>
      </div>
      <span role="status" className={`inline-flex min-h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium ${pillTone[card.status]}`}>
        {making ? <span aria-hidden="true" className="size-2.5 animate-spin rounded-full border-2 border-default border-t-foreground motion-reduce:animate-none" /> : null}
        {card.statusLabel}
      </span>
    </div>

    {card.status === 'needs_answers' ? <form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); void card.submitAnswers() }}>
      <p className="text-sm leading-6 text-muted">A few questions first, so the roadmap fits you.</p>
      {card.questions.length === 0 ? <p className="text-sm text-muted">Loading the questions…</p> : null}
      {card.questions.map((question) => <QuestionField key={question.id} question={question} value={card.answers[question.id] ?? ''} disabled={card.answering} onAnswer={(answer) => card.setAnswer(question.id, answer)} />)}
      {card.answerError ? <p role="alert" className="text-sm text-danger">{apiErrorMessage(card.answerError)}</p> : null}
      {card.questions.length ? <div className="flex justify-end">
        <button type="submit" disabled={!card.canSubmitAnswers} className={buttonPrimary}>{card.answering ? 'Sending…' : 'Make my roadmap'}</button>
      </div> : null}
    </form> : null}

    {card.steps.length ? <ol className="mt-3 space-y-1.5" aria-label="Steps">
      {card.steps.map((step, index) => <li key={step.id} className="flex min-w-0 items-start gap-2.5 text-sm leading-6">
        <span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-surface text-xs font-medium text-muted">{index + 1}</span>
        <span className="min-w-0 flex-1 break-words text-foreground">{step.title}{step.detail ? <span className="text-subtle"> · {step.detail}</span> : null}</span>
      </li>)}
      {card.moreSteps ? <li className="pl-7 text-sm text-muted">and {card.moreSteps} more</li> : null}
    </ol> : null}

    {card.status === 'failed' ? <p className="mt-3 text-sm leading-6 text-muted">This didn’t finish. Ask again in the chat to start a new one.</p> : null}
    {card.status === 'missing' ? <p className="mt-3 text-sm leading-6 text-muted">This was deleted.</p> : null}

    {card.status !== 'missing' ? <div className="mt-3 flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 basis-40">
        <label htmlFor={spaceId} className="block pb-1 text-xs font-medium text-muted">Save to</label>
        <Select id={spaceId} value={card.spaceValue} disabled={card.moving} onChange={(event) => void card.moveTo(event.target.value)}
          className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-sm text-foreground">
          {card.spaceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </Select>
      </div>
      <button type="button" onClick={card.open} disabled={card.status !== 'ready'} className={buttonSecondary}>Open</button>
    </div> : null}
    {card.moveError ? <p role="alert" className="mt-2 text-sm text-danger">{apiErrorMessage(card.moveError)}</p> : null}
  </article>
}

/** One clarification question: tap a chip, pick from the glossy list, or type an answer. */
function QuestionField({ question, value, disabled, onAnswer }: {
  question: ReturnType<typeof useStudyChatCard>['questions'][number]
  value: string
  disabled: boolean
  onAnswer: (answer: string) => void
}) {
  const fieldId = useId()
  if (question.control === 'chips') return <fieldset disabled={disabled} className="min-w-0">
    <legend className="text-sm font-medium leading-6 text-foreground">{question.prompt}</legend>
    <div className="mt-1.5 flex flex-wrap gap-2">
      {question.options?.map((option) => <button key={option} type="button" aria-pressed={value === option} onClick={() => onAnswer(option)}
        className={`inline-flex min-h-11 max-w-full items-center rounded-full border px-3.5 text-sm transition-colors disabled:opacity-60 ${value === option ? 'border-strong bg-surface font-medium text-foreground' : 'border-default bg-raised text-muted hover:border-strong hover:text-foreground'}`}>
        <span className="min-w-0 break-words">{option}</span>
      </button>)}
    </div>
  </fieldset>
  return <div className="min-w-0">
    <label htmlFor={fieldId} className="block text-sm font-medium leading-6 text-foreground">{question.prompt}</label>
    {question.control === 'select' ? <Select id={fieldId} value={value} disabled={disabled} onChange={(event) => onAnswer(event.target.value)}
      className="mt-1.5 min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-sm text-foreground">
      <option value="">Choose…</option>
      {question.options?.map((option) => <option key={option} value={option}>{option}</option>)}
    </Select> : question.control === 'hours' ? <span className="mt-1.5 flex items-center gap-2">
      <input id={fieldId} type="text" inputMode="decimal" value={value} disabled={disabled} onChange={(event) => onAnswer(hoursAnswer(event.target.value))} placeholder="e.g. 4"
        className="min-h-11 w-24 rounded-xl border border-default bg-surface px-3 text-base text-foreground outline-none placeholder:text-subtle focus-visible:border-strong sm:text-sm" />
      <span className="text-sm text-muted">hours a week</span>
    </span> : <input id={fieldId} type="text" value={value} disabled={disabled} onChange={(event) => onAnswer(event.target.value)} placeholder="Your answer"
      className="mt-1.5 min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground outline-none placeholder:text-subtle focus-visible:border-strong sm:text-sm" />}
  </div>
}
