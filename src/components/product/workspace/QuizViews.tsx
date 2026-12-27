'use client'

import { useState } from 'react'
import { AppIcon } from '../AppIcon'
import { apiErrorMessage } from '../../../lib/api/errors'
import type { AttemptDto, AttemptResultDto, QuizQuestionDto, ResultQuestionDto } from '../../../lib/api/quiz'
import { useQuiz, useQuizAttempt, useQuizScreen, useQuizTaker, type QuizAttemptValue } from '@/hooks/use-quiz'
import {
  QUIZ_SHORT_ANSWER_MAX,
  citationToChip,
  formatAnswerText,
  formatPromptDisplay,
  historySummaryCopy,
  isChoiceType,
  moveOrderingItem,
  optionLetter,
  orderingFromOptions,
  questionTypeHint,
  resultExplanation,
  resultOptionRows,
  saveIndicatorCopy,
  scoreCopy,
  scoreRatio,
  segmentState,
  setBlank,
  setMatch,
  splitFillBlanks,
  submitConfirmCopy,
  toggleMultiSelect,
  type DraftAnswer,
} from './quizModel'
import { ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageFrame, PageHeading, SplitButton, Tabs, buttonPrimary, buttonQuiet, buttonSecondary, iconButton, inputClass } from './ui'
import { LiveText } from './LiveText'
import { StudySources } from './StudySources'
import { CollabQuizResultSummary, CollabQuizSessions, useQuizGroupSessions } from './CollabQuizPanel'
import { Select } from '@/components/product/workspace/Select'

/** The quiz screen: attempt history, or the open attempt's taker/result. */
export function QuizView({ quizId }: { quizId: string }) {
  const { openAttempt } = useQuiz()
  if (openAttempt && openAttempt.quizId === quizId) return <QuizAttemptScreen key={openAttempt.attemptId} quizId={quizId} attemptId={openAttempt.attemptId} />
  return <QuizHistoryScreen quizId={quizId} />
}

function OfflineNotice({ copy }: { copy: string }) {
  return <div role="status" className="mt-6 flex items-center gap-2 rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">
    <AppIcon name="alert" className="size-4 shrink-0" />{copy}
  </div>
}

function QuizHistoryScreen({ quizId }: { quizId: string }) {
  const { online, history, historyStatus, starting, startError, clearStartError, startAttempt, resumeAttempt } = useQuizScreen(quizId)
  const group = useQuizGroupSessions(quizId)
  const [tab, setTab] = useState<'attempts' | 'group'>('attempts')

  const handleStartGroupQuiz = async () => {
    setTab('group')
    await group.startSession('QUIZ')
  }

  const handleStartTimedTest = async (minutes = 15) => {
    setTab('group')
    await group.startSession('TEST', minutes)
  }

  return <PageFrame>
    <PageHeading title="Quiz" subtitle="Start a new attempt or pick up where you left off. Each attempt is graded when you submit it."
      actions={
        <SplitButton
          label={starting ? 'Starting…' : 'Start attempt'}
          icon="edit"
          onClick={() => void startAttempt()}
          menuLabel="Group quiz options"
          items={[
            { label: 'Start group quiz', icon: 'checkCircle', onSelect: () => void handleStartGroupQuiz(), disabled: group.busy || !online },
            { label: 'Start timed test (15 min)', icon: 'clock', onSelect: () => void handleStartTimedTest(15), disabled: group.busy || !online },
          ]}
        />
      } />
    {!online ? <OfflineNotice copy="You’re offline. Your past attempts are listed when you reconnect." /> : null}
    {startError ? <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(startError)}</span>
      <button type="button" onClick={clearStartError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    <div className="mt-8">
      <Tabs
        label="Quiz views"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'attempts', label: 'Attempts', count: history.length },
          { id: 'group', label: 'Group sessions', count: group.sessions.length },
        ]}
      />
    </div>
    <div className="mt-6">
      {tab === 'group' ? (
        <CollabQuizSessions
          quizId={quizId}
          sessions={group.sessions}
          loading={group.loading}
          busy={group.busy}
          error={group.error}
          onStartGroupQuiz={() => void handleStartGroupQuiz()}
          onStartTimedTest={(mins) => void handleStartTimedTest(mins)}
          onRefresh={group.refresh}
          onOpenAttempt={resumeAttempt}
        />
      ) : historyStatus.loading ? <ListSkeleton rows={4} label="Loading attempts" />
        : historyStatus.error ? <ErrorState message={apiErrorMessage(historyStatus.error)} onRetry={historyStatus.retry} />
        : history.length ? <ul className="divide-y divide-default border-y border-default">
        {history.map((summary) => {
          const inProgress = summary.state === 'IN_PROGRESS'
          return <li key={summary.attemptId} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-muted"><AppIcon name="history" className="size-4" /></span>
            <span className="min-w-0 flex-1 basis-48">
              <span className="block truncate text-sm font-medium text-foreground">{inProgress ? 'Attempt in progress' : 'Submitted attempt'}</span>
              <span className="mt-0.5 block truncate text-xs text-muted">{historySummaryCopy(summary)}</span>
            </span>
            <button type="button" onClick={() => resumeAttempt(summary.attemptId)} disabled={starting} className={buttonSecondary}>
              {inProgress ? 'Resume' : 'View result'}
            </button>
          </li>
        })}
      </ul> : <EmptyState icon="edit" title="No attempts yet" body="Start your first attempt when you’re ready. Your answers save as you go." action={!online ? undefined : <button type="button" onClick={() => void startAttempt()} disabled={starting} className={buttonPrimary}>{starting ? 'Starting…' : 'Start attempt'}</button>} />}
    </div>
  </PageFrame>
}

function QuizAttemptScreen({ quizId, attemptId }: { quizId: string; attemptId: string }) {
  const value = useQuizAttempt(quizId, attemptId)
  const { attempt, attemptStatus, result, resultStatus, backToHistory } = value
  if (attemptStatus.loading) return <PageFrame>
    <PageHeading title="Quiz" actions={<button type="button" onClick={backToHistory} className={buttonSecondary}>All attempts</button>} />
    <div className="mt-8"><ListSkeleton rows={3} label="Loading attempt" /></div>
  </PageFrame>
  if (attemptStatus.error || !attempt) return <PageFrame>
    <PageHeading title="Quiz" actions={<button type="button" onClick={backToHistory} className={buttonSecondary}>All attempts</button>} />
    <div className="mt-8"><ErrorState message={apiErrorMessage(attemptStatus.error)} onRetry={attemptStatus.retry} /></div>
  </PageFrame>
  if (attempt.state === 'SUBMITTED' || result) {
    if (!result && resultStatus.loading) return <PageFrame>
      <PageHeading title={attempt.title} actions={<button type="button" onClick={backToHistory} className={buttonSecondary}>All attempts</button>} />
      <div className="mt-8"><ListSkeleton rows={3} label="Loading result" /></div>
    </PageFrame>
    if (!result) return <PageFrame>
      <PageHeading title={attempt.title} actions={<button type="button" onClick={backToHistory} className={buttonSecondary}>All attempts</button>} />
      <div className="mt-8"><ErrorState message={apiErrorMessage(resultStatus.error)} onRetry={resultStatus.retry} /></div>
    </PageFrame>
    return <QuizResultScreen value={value} attempt={attempt} />
  }
  return <QuizTakerScreen value={value} attempt={attempt} />
}

function QuizTakerScreen({ value, attempt }: { value: QuizAttemptValue; attempt: AttemptDto }) {
  const { online, draft, saveState, savedAt, saveError, saveExpired, retrySave, answered, total, timeLeft } = value
  const taker = useQuizTaker(value)
  const { index, question } = taker
  return <div className="mx-auto flex w-full max-w-[44rem] flex-col px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 sm:px-8">
    <header className="flex items-center gap-2 sm:gap-3">
      <button type="button" onClick={taker.requestLeave} aria-label="Leave quiz" className={iconButton}><AppIcon name="close" className="size-5" /></button>
      <ol aria-label="Questions" className="flex min-w-0 flex-1 gap-1">
        {attempt.questions.map((item, position) => {
          const state = segmentState(item, draft[item.id], position, index)
          return <li key={item.id} className="min-w-0 flex-1">
            <button type="button" onClick={() => taker.goTo(position)} aria-current={state === 'current' ? 'step' : undefined}
              aria-label={`Question ${position + 1}${state === 'answered' ? ', answered' : ''}`} className="group grid min-h-11 w-full place-items-center">
              <span className={`h-1.5 w-full rounded-full transition-colors motion-reduce:transition-none ${state === 'current' ? 'bg-button' : state === 'answered' ? 'bg-added' : 'bg-strong/40'}`} />
            </button>
          </li>
        })}
      </ol>
      <span role="status" className="shrink-0 text-sm font-semibold tabular-nums text-muted">{index + 1} of {total}</span>
    </header>
    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-xs text-muted">
      <span className="truncate">{attempt.title}</span>
      <span className="inline-flex items-center gap-3">
        {timeLeft ? <span role="timer" className="inline-flex items-center gap-1.5"><AppIcon name="clock" className="size-3.5" />{timeLeft}</span> : null}
        <span role="status" className="inline-flex items-center gap-1.5">
          <AppIcon name={saveState === 'error' ? 'alert' : saveState === 'saved' ? 'check' : 'clock'} className="size-3.5" />{saveIndicatorCopy(saveState, savedAt)}
        </span>
      </span>
    </div>
    {!online ? <OfflineNotice copy="You’re offline. Your answers stay on this page and save when you reconnect." /> : null}
    {saveExpired ? <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">Time is up — autosave closed, but submitting now will still include your answers.</span>
    </div> : saveError ? <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(saveError)}</span>
      <button type="button" onClick={retrySave} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Try again</button>
    </div> : null}
    {!question ? <div className="mt-8"><EmptyState icon="document" title="No questions" body="This attempt has no questions to answer." /></div> : <>
      <main className="pb-6 pt-5">
        <QuestionCard key={question.id} value={value} question={question} index={index} answer={draft[question.id]} instructions={index === 0 ? attempt.instructions : null} />
      </main>
      <footer className="flex items-center justify-between gap-3 border-t border-default pt-4">
        <button type="button" onClick={taker.goBack} disabled={taker.isFirst} className={buttonSecondary}>Back</button>
        <p className="hidden text-xs text-muted sm:block">{answered} of {total} answered</p>
        <button type="button" onClick={taker.goNext} disabled={value.submitting || (taker.isLast && !online)} title={taker.isLast && !online ? 'Reconnect to submit' : undefined} className={buttonPrimary}>
          {taker.isLast ? (value.submitting ? 'Submitting…' : 'Finish') : 'Next'}
        </button>
      </footer>
    </>}
    <SubmitDialog value={value} />
    <ConfirmDialog open={taker.leaveOpen} onClose={taker.cancelLeave} onConfirm={taker.confirmLeave} title="Leave this quiz?" body="Some answers haven’t finished saving. You can resume this attempt later, but the latest changes may be lost." confirmLabel="Leave" destructive />
  </div>
}

function SubmitDialog({ value }: { value: QuizAttemptValue }) {
  const { answered, total, confirming, cancelSubmit, submitting, submitError, clearSubmitError, confirmSubmit } = value
  const copy = submitConfirmCopy(answered, total)
  return <>
    {submitError ? <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(submitError)}</span>
      <button type="button" onClick={clearSubmitError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    <ConfirmDialog open={confirming} onClose={cancelSubmit} onConfirm={() => void confirmSubmit()} title={copy.title} body={copy.body} confirmLabel={submitting ? 'Submitting…' : 'Submit'} />
  </>
}

const optionRow = 'flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl border border-default bg-raised px-3.5 py-2.5 text-left transition-colors motion-reduce:transition-none hover:border-strong has-[:checked]:border-button has-[:checked]:bg-surface has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-button/15'

function LetterBadge({ letter, filled }: { letter: string; filled: boolean }) {
  return <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-lg border text-sm font-semibold transition-colors motion-reduce:transition-none ${filled ? 'border-button bg-button text-inverse' : 'border-default bg-surface text-muted'}`}>{letter}</span>
}

function QuestionCard({ value, question, index, answer, instructions }: { value: QuizAttemptValue; question: QuizQuestionDto; index: number; answer: DraftAnswer; instructions: string | null }) {
  const { clearAnswer } = value
  const hint = questionTypeHint(question.type)
  const clearable = answer !== undefined && answer !== null
  return <fieldset className="min-w-0">
    <legend className="sr-only">Question {index + 1}, {question.points} {question.points === 1 ? 'point' : 'points'}</legend>
    {instructions ? <p className="mb-4 rounded-xl bg-surface px-4 py-3 text-sm text-muted">{instructions}</p> : null}
    <p className="text-sm font-semibold uppercase tracking-[0.1em] text-muted">Question {index + 1} · {question.points} {question.points === 1 ? 'point' : 'points'}</p>
    {question.type !== 'FILL_IN_THE_BLANK' ? <p className="mt-2 font-display text-xl leading-snug text-foreground sm:text-2xl"><LiveText text={question.prompt} /></p> : null}
    {hint ? <p className="mt-2 text-sm text-muted">{hint}</p> : null}
    <div className="mt-6">
      <QuestionInput value={value} question={question} answer={answer} />
    </div>
    {clearable ? <div className="mt-3"><button type="button" onClick={() => clearAnswer(question.id)} className={buttonQuiet}>Clear answer</button></div> : null}
  </fieldset>
}

function QuestionInput({ value, question, answer }: { value: QuizAttemptValue; question: QuizQuestionDto; answer: DraftAnswer }) {
  const { setAnswer } = value
  const group = `quiz-${question.id}`
  switch (question.type) {
    case 'SINGLE_CHOICE':
      return <div className="grid gap-2.5">
        {(question.options ?? []).map((option, position) => <label key={option.id} className={optionRow}>
          <input type="radio" name={group} checked={answer === option.id} onChange={() => setAnswer(question.id, option.id)} className="sr-only" />
          <LetterBadge letter={optionLetter(position)} filled={answer === option.id} />
          <span className="min-w-0 text-base text-foreground"><LiveText text={option.text} /></span>
        </label>)}
      </div>
    case 'TRUE_FALSE':
      return <div className="grid gap-2.5">
        {[{ label: 'True', value: true }, { label: 'False', value: false }].map((choice, position) => <label key={choice.label} className={optionRow}>
          <input type="radio" name={group} checked={answer === choice.value} onChange={() => setAnswer(question.id, choice.value)} className="sr-only" />
          <LetterBadge letter={optionLetter(position)} filled={answer === choice.value} />
          <span className="text-base text-foreground">{choice.label}</span>
        </label>)}
      </div>
    case 'MULTIPLE_SELECT':
      return <div className="grid gap-2.5">
        {(question.options ?? []).map((option, position) => {
          const selected = Array.isArray(answer) && answer.includes(option.id)
          return <label key={option.id} className={optionRow}>
            <input type="checkbox" checked={selected} onChange={() => setAnswer(question.id, toggleMultiSelect(answer, option.id))} className="sr-only" />
            <LetterBadge letter={optionLetter(position)} filled={selected} />
            <span className="min-w-0 text-base text-foreground"><LiveText text={option.text} /></span>
          </label>
        })}
      </div>
    case 'SHORT_ANSWER':
      return <input type="text" value={typeof answer === 'string' ? answer : ''} maxLength={QUIZ_SHORT_ANSWER_MAX}
        onChange={(event) => setAnswer(question.id, event.target.value === '' ? null : event.target.value)}
        aria-label="Your answer" placeholder="Type your answer" className={`${inputClass} !mt-0 min-h-14 rounded-2xl`} />
    case 'FILL_IN_THE_BLANK': {
      const fills = typeof answer === 'object' && answer !== null && !Array.isArray(answer) ? (answer as Record<string, string>) : {}
      return <p className="font-display text-2xl leading-[2.75rem] text-foreground">
        {splitFillBlanks(question.prompt).map((run, runIndex) => run.kind === 'text'
          ? <span key={runIndex}>{run.text}</span>
          : <input key={runIndex} type="text" value={fills[run.id] ?? ''} maxLength={QUIZ_SHORT_ANSWER_MAX}
            onChange={(event) => setAnswer(question.id, setBlank(answer, run.id, event.target.value))}
            aria-label={`Fill in blank ${run.id}`} placeholder={run.id}
            className="mx-1 inline-block min-h-11 w-full max-w-44 rounded-xl border border-default bg-surface px-3 align-baseline font-sans text-base text-foreground transition-[border-color,box-shadow] placeholder:text-subtle focus-visible:border-button focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-button/15 sm:w-44" />)}
      </p>
    }
    case 'MATCHING': {
      const map = typeof answer === 'object' && answer !== null && !Array.isArray(answer) ? (answer as Record<string, string>) : {}
      const left = question.options ?? []
      const right = question.right ?? []
      return <div className="grid gap-3">
        {left.map((option) => {
          const usedElsewhere = new Set(Object.entries(map).filter(([key]) => key !== option.id).map(([, rightId]) => rightId))
          return <div key={option.id} className="grid gap-1.5 rounded-2xl border border-default bg-raised p-3 sm:grid-cols-2 sm:items-center sm:gap-3">
            <p className="min-w-0 text-base text-foreground"><LiveText text={option.text} /></p>
            <Select value={map[option.id] ?? ''} onChange={(event) => setAnswer(question.id, setMatch(answer, option.id, event.target.value === '' ? null : event.target.value))}
              aria-label={`Match for ${option.text}`} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
              <option value="">Choose…</option>
              {right.map((item) => <option key={item.id} value={item.id} disabled={usedElsewhere.has(item.id)}>{item.text}</option>)}
            </Select>
          </div>
        })}
      </div>
    }
    case 'ORDERING': {
      const order = Array.isArray(answer) && answer.length > 0 ? answer : orderingFromOptions(question)
      const byId = new Map((question.options ?? []).map((option) => [option.id, option.text] as const))
      return <ol className="grid gap-2.5">
        {order.map((optionId, position) => <li key={optionId} className="flex min-h-14 items-center gap-2 rounded-2xl border border-default bg-raised px-2 py-1">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center text-sm font-semibold text-muted">{position + 1}</span>
          <span className="min-w-0 flex-1 text-base text-foreground">{byId.get(optionId) ?? optionId}</span>
          <span className="flex shrink-0 gap-1">
            <button type="button" onClick={() => setAnswer(question.id, moveOrderingItem(order, position, -1))} disabled={position === 0}
              aria-label={`Move ${byId.get(optionId) ?? optionId} up`} className="grid min-h-11 min-w-11 place-items-center rounded-lg px-2 text-sm font-semibold text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-40">↑</button>
            <button type="button" onClick={() => setAnswer(question.id, moveOrderingItem(order, position, 1))} disabled={position === order.length - 1}
              aria-label={`Move ${byId.get(optionId) ?? optionId} down`} className="grid min-h-11 min-w-11 place-items-center rounded-lg px-2 text-sm font-semibold text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-40">↓</button>
          </span>
        </li>)}
      </ol>
    }
  }
}

function ScoreRing({ result }: { result: AttemptResultDto }) {
  const ratio = scoreRatio(result)
  const radius = 44
  const circumference = 2 * Math.PI * radius
  return <div className="relative grid size-32 shrink-0 place-items-center" role="img" aria-label={`${result.score} of ${result.maxScore} points`}>
    <svg viewBox="0 0 100 100" className="size-full -rotate-90">
      <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="8" className="stroke-strong/30" />
      <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="8" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - ratio)}
        className={`transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none ${result.passed ? 'stroke-added' : 'stroke-danger'}`} />
    </svg>
    <span className="absolute text-center font-display leading-tight text-foreground"><span className="block text-2xl">{result.score}</span><span className="block text-xs text-muted">of {result.maxScore}</span></span>
  </div>
}

function QuizResultScreen({ value, attempt }: { value: QuizAttemptValue; attempt: AttemptDto }) {
  const { online, result, resultStatus, backToHistory } = value
  if (!result) return null
  const copy = scoreCopy(result)
  return <PageFrame>
    <div className="flex items-center justify-between gap-3">
      <button type="button" onClick={backToHistory} aria-label="Back to all attempts" className={iconButton}><AppIcon name="close" className="size-5" /></button>
      <button type="button" onClick={backToHistory} className={buttonSecondary}>All attempts</button>
    </div>
    <section aria-label="Score" className="mx-auto mt-4 flex max-w-[44rem] flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
      <ScoreRing result={result} />
      <div className="min-w-0">
        <h1 className="font-display text-3xl text-foreground">{copy.headline}</h1>
        <p className="mt-1 text-sm text-muted">{copy.detail}</p>
        <p className="mt-1 text-sm text-muted">“{attempt.title}” · {result.questions.length} {result.questions.length === 1 ? 'question' : 'questions'}</p>
      </div>
    </section>
    <div className="mx-auto max-w-[44rem]">
      <CollabQuizResultSummary quizId={attempt.quizId} />
      {!online ? <OfflineNotice copy="You’re offline. The result below is the graded score from the server." /> : null}
      {!result.explanationsComplete ? <div role="status" className="mt-6 flex items-center gap-2 rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">
        <AppIcon name="clock" className="size-4 shrink-0" />Explanations are still being written. This page updates on its own.
      </div> : null}
      {resultStatus.error ? <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
        <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(resultStatus.error)}</span>
        <button type="button" onClick={resultStatus.retry} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Try again</button>
      </div> : null}
      {result.questions.length === 0 ? <div className="mt-6"><EmptyState icon="document" title="No questions" body="This result has no questions to show." /></div>
        : <ol className="mt-6 grid gap-5">
          {result.questions.map((question, index) => <li key={question.id}><ResultCard question={question} index={index} /></li>)}
        </ol>}
    </div>
  </PageFrame>
}

function ResultCard({ question, index }: { question: ResultQuestionDto; index: number }) {
  const explanation = resultExplanation(question)
  const rows = isChoiceType(question.type) ? resultOptionRows(question) : null
  return <article aria-labelledby={`result-${question.id}`} className="rounded-[1.4rem] border border-default bg-raised p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-semibold uppercase tracking-[0.1em] text-muted">Question {index + 1} · {question.correct ? question.points : 0} of {question.points} {question.points === 1 ? 'point' : 'points'}</p>
      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${question.correct ? 'bg-added-surface text-added' : 'bg-danger-surface text-danger'}`}>
        <AppIcon name={question.correct ? 'checkCircle' : 'alert'} className="size-3.5" />{question.correct ? 'Correct' : 'Incorrect'}
      </span>
    </div>
    <h2 id={`result-${question.id}`} className="mt-2 font-display text-xl leading-snug text-foreground">{question.type === 'FILL_IN_THE_BLANK' ? formatPromptDisplay(question.prompt) : <LiveText text={question.prompt} />}</h2>
    {rows ? <ul aria-label="Options" className="mt-4 grid gap-2">
      {rows.map((row) => {
        const wrong = row.yours && !row.correct
        const tone = row.correct ? 'border-added bg-added-surface' : wrong ? 'border-danger bg-danger-surface' : 'border-default bg-surface'
        return <li key={row.id} className={`flex min-h-12 items-center gap-3 rounded-2xl border px-3 py-2 ${tone}`}>
          <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-lg text-sm font-semibold ${row.correct ? 'bg-added text-inverse' : wrong ? 'bg-danger text-inverse' : 'border border-default bg-raised text-muted'}`}>{row.letter}</span>
          <span className="min-w-0 flex-1 text-base text-foreground">{row.text}</span>
          {row.yours || row.correct ? <span className={`shrink-0 text-xs font-semibold ${row.correct ? 'text-added' : 'text-danger'}`}>{row.yours && row.correct ? 'Your answer · Correct' : row.yours ? 'Your answer' : 'Correct answer'}</span> : null}
        </li>
      })}
    </ul> : <dl className="mt-4 grid gap-2">
      <div className={`rounded-2xl border px-4 py-3 ${question.correct ? 'border-added bg-added-surface' : 'border-danger bg-danger-surface'}`}>
        <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Your answer</dt>
        <dd className="mt-1 text-base text-foreground">{formatAnswerText(question, question.yourAnswer)}</dd>
      </div>
      {!question.correct ? <div className="rounded-2xl border border-added bg-added-surface px-4 py-3">
        <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Correct answer</dt>
        <dd className="mt-1 text-base text-foreground">{formatAnswerText(question, question.correctAnswer)}</dd>
      </div> : null}
    </dl>}
    {explanation ? <p className="mt-4 text-sm leading-7 text-muted"><LiveText text={explanation} /></p>
      : <p role="status" className="mt-4 text-sm text-subtle">Explanation on its way…</p>}
    {question.citations.length > 0 ? <div className="mt-2"><CitationChips question={question} /></div> : null}
  </article>
}

function CitationChips({ question }: { question: ResultQuestionDto }) {
  return <StudySources citations={question.citations.map(citationToChip)} />
}
