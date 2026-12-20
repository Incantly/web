'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createFeatureContext, useFeatureContext } from '@/components/product/features/createFeatureContext'
import { useCurrentUser } from '@/components/product/SessionGate'
import type { ListStatus } from '@/components/product/workspace/views'
import {
  QUIZ_RESULT_POLL_MS,
  QUIZ_SAVE_DEBOUNCE_MS,
  attemptDeadline,
  clampIndex,
  isChoiceType,
  optionIndexForKey,
  toggleMultiSelect,
  countAnswered,
  draftFromAttempt,
  timeLeftCopy,
  type DraftAnswers,
} from '@/components/product/workspace/quizModel'
import { isApiError } from '@/lib/api/errors'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import { quizApi, type AttemptDto, type AttemptResultDto, type AttemptSummaryDto, type QuizAnswerInput, type QuizAnswerMap } from '@/lib/api/quiz'
import { confirmActionMachine, useMachine } from '@/lib/state-machine'
import { useOnlineStatus } from '@/hooks/use-sharing'

export const quizHistoryKey = (userId: string, quizId: string) => ['quiz-history', userId, quizId] as const
export const quizAttemptKey = (userId: string, attemptId: string) => ['quiz-attempt', userId, attemptId] as const
export const quizResultKey = (userId: string, attemptId: string) => ['quiz-result', userId, attemptId] as const

export type OpenQuizAttempt = { quizId: string; attemptId: string }

export type QuizValue = {
  online: boolean
  /** The attempt open in the taker or result view, if any (memory only). */
  openAttempt: OpenQuizAttempt | null
  openQuizAttempt: (quizId: string, attemptId: string) => void
  closeQuizAttempt: () => void
}

export const QuizContext = createFeatureContext<QuizValue>('Quiz')

/** Which quiz attempt is open, plus the connection state quiz surfaces render. Runs once, in `QuizProvider`. */
export function useQuizState(): QuizValue {
  const online = useOnlineStatus()
  const [openAttempt, setOpenAttempt] = useState<OpenQuizAttempt | null>(null)
  const openQuizAttempt = useCallback((quizId: string, attemptId: string) => setOpenAttempt({ quizId, attemptId }), [])
  const closeQuizAttempt = useCallback(() => setOpenAttempt(null), [])
  return useMemo<QuizValue>(() => ({ online, openAttempt, openQuizAttempt, closeQuizAttempt }), [online, openAttempt, openQuizAttempt, closeQuizAttempt])
}

/** The open quiz attempt and connection state. Must be used inside `WorkspaceProviders`. */
export function useQuiz(): QuizValue {
  return useFeatureContext(QuizContext)
}

export type QuizScreenValue = {
  online: boolean
  history: AttemptSummaryDto[]
  historyStatus: ListStatus
  starting: boolean
  startError: unknown
  clearStartError: () => void
  /** Starts an attempt and opens it in the taker. Stays on errors for the view to render. */
  startAttempt: () => Promise<void>
  resumeAttempt: (attemptId: string) => void
  backToHistory: () => void
}

/**
 * One quiz's attempt history plus starting and resuming. The quiz screen only
 * draws this state; taking and results live in `useQuizAttempt`.
 */
export function useQuizScreen(quizId: string): QuizScreenValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { online, openQuizAttempt, closeQuizAttempt } = useQuiz()
  const query = useQuery({
    queryKey: quizHistoryKey(user.id, quizId),
    queryFn: ({ signal }) => quizApi.history(quizId, signal),
    meta: { silentErrors: true },
  })
  const { isPending, isError, error, refetch } = query
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<unknown>(null)

  const startAttempt = useCallback(async () => {
    if (starting) return
    setStarting(true)
    setStartError(null)
    try {
      // One key per Start press, reused unchanged if the request itself retries.
      const started = await quizApi.start(quizId, newIdempotencyKey())
      void client.invalidateQueries({ queryKey: quizHistoryKey(user.id, quizId) })
      openQuizAttempt(quizId, started.attempt.attemptId)
    } catch (failure) {
      setStartError(failure)
    } finally {
      setStarting(false)
    }
  }, [starting, quizId, user.id, client, openQuizAttempt])

  const resumeAttempt = useCallback((attemptId: string) => openQuizAttempt(quizId, attemptId), [openQuizAttempt, quizId])
  const backToHistory = useCallback(() => closeQuizAttempt(), [closeQuizAttempt])
  const clearStartError = useCallback(() => setStartError(null), [])

  return useMemo<QuizScreenValue>(() => ({
    online,
    history: query.data ?? [],
    historyStatus: { loading: isPending, error: isError ? error : null, retry: () => void refetch() },
    starting,
    startError,
    clearStartError,
    startAttempt,
    resumeAttempt,
    backToHistory,
  }), [online, query.data, isPending, isError, error, refetch, starting, startError, clearStartError, startAttempt, resumeAttempt, backToHistory])
}

export type QuizSaveState = 'idle' | 'saving' | 'saved' | 'error' | 'offline'

export type QuizAttemptValue = {
  online: boolean
  attempt: AttemptDto | null
  attemptStatus: ListStatus
  draft: DraftAnswers
  setAnswer: (questionId: string, value: QuizAnswerInput | undefined) => void
  /** Clears one question: sends null so the server drops the saved answer. */
  clearAnswer: (questionId: string) => void
  saveState: QuizSaveState
  savedAt: number | null
  saveError: unknown
  retrySave: () => void
  /** True when the save failed because the timed attempt expired: submit instead. */
  saveExpired: boolean
  answered: number
  total: number
  /** Countdown from the server deadline, or null when untimed. */
  timeLeft: string | null
  confirming: boolean
  requestSubmit: () => void
  cancelSubmit: () => void
  submitting: boolean
  submitError: unknown
  clearSubmitError: () => void
  /** Grades once and shows the result. Stays on errors for the view to render. */
  confirmSubmit: () => Promise<void>
  result: AttemptResultDto | null
  resultStatus: ListStatus
  backToHistory: () => void
}

function sameAnswer(left: QuizAnswerInput | undefined, right: QuizAnswerInput | undefined): boolean {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null)
}

/** Draft entries that differ from the last saved snapshot, ready to merge. */
function dirtyEntries(draft: DraftAnswers, saved: DraftAnswers): QuizAnswerMap {
  const dirty: QuizAnswerMap = {}
  for (const key of new Set([...Object.keys(draft), ...Object.keys(saved)])) {
    const value = draft[key]
    if (!sameAnswer(value, saved[key]) && value !== undefined) dirty[key] = value
  }
  return dirty
}

/**
 * Taking one attempt: the draft answers, debounced autosave with a saved
 * indicator, submit with confirm, and the scored result. Scoring stays
 * server-side; this only sends answers and renders what comes back.
 */
export function useQuizAttempt(quizId: string, attemptId: string): QuizAttemptValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { online, closeQuizAttempt } = useQuiz()
  const attemptQuery = useQuery({
    queryKey: quizAttemptKey(user.id, attemptId),
    queryFn: ({ signal }) => quizApi.getAttempt(attemptId, signal),
    meta: { silentErrors: true },
  })
  const attempt = attemptQuery.data ?? null
  const submitted = attempt?.state === 'SUBMITTED'

  const [justSubmitted, setJustSubmitted] = useState(false)
  const resultQuery = useQuery({
    queryKey: quizResultKey(user.id, attemptId),
    queryFn: ({ signal }) => quizApi.result(attemptId, signal),
    enabled: submitted || justSubmitted,
    // Explanations land in the background: re-read until they are complete.
    refetchInterval: (query) => (query.state.data?.explanationsComplete === false ? QUIZ_RESULT_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const result = resultQuery.data ?? null

  const [draft, setDraft] = useState<DraftAnswers>({})
  const [hydratedId, setHydratedId] = useState<string | null>(null)
  /** The last answers the server confirmed, for the dirty check. */
  const [saved, setSaved] = useState<DraftAnswers>({})
  const [saveState, setSaveState] = useState<QuizSaveState>('idle')
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [saveError, setSaveError] = useState<unknown>(null)
  const [saveExpired, setSaveExpired] = useState(false)
  const [saveNonce, setSaveNonce] = useState(0)
  const saveSeq = useRef(0)

  // A fresh attempt (or a resumed one) starts the draft from its saved answers.
  // Adjusted during render from the previous attempt id, so no effect is needed.
  if (attempt && hydratedId !== attempt.attemptId) {
    const next = draftFromAttempt(attempt)
    setDraft(next)
    setSaved(next)
    setHydratedId(attempt.attemptId)
    setSaveState('idle')
    setSaveError(null)
    setSaveExpired(false)
    setJustSubmitted(false)
  }

  const saveNow = useCallback(async (answers: QuizAnswerMap) => {
    const seq = ++saveSeq.current
    setSaveState('saving')
    try {
      const merged = await quizApi.saveAnswers(attemptId, answers)
      if (saveSeq.current !== seq) return
      setSaved((current) => ({ ...current, ...answers }))
      client.setQueryData<AttemptDto>(quizAttemptKey(user.id, attemptId), merged)
      setSaveState('saved')
      setSavedAt(Date.now())
      setSaveError(null)
    } catch (failure) {
      if (saveSeq.current !== seq) return
      if (isApiError(failure, 'QUIZ_ATTEMPT_SUBMITTED')) {
        setSaved((current) => ({ ...current, ...answers }))
      } else if (isApiError(failure, 'QUIZ_ATTEMPT_EXPIRED')) {
        // Keep unsaved answers dirty so confirmSubmit merges them within the 30s grace window.
        setSaveExpired(true)
      }
      setSaveState('error')
      setSaveError(failure)
    }
  }, [attemptId, user.id, client])

  // Autosave: debounce the draft, hold it while offline, retry on reconnect.
  useEffect(() => {
    if (!attempt || submitted || justSubmitted || saveExpired || hydratedId !== attempt.attemptId || !online) return
    const dirty = dirtyEntries(draft, saved)
    if (Object.keys(dirty).length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- revert indicator when an edit returns to its saved value
      setSaveState((current) => (current === 'saving' ? (savedAt ? 'saved' : 'idle') : current))
      return
    }
    const timer = setTimeout(() => void saveNow(dirty), QUIZ_SAVE_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [attempt, submitted, justSubmitted, saveExpired, hydratedId, draft, saved, savedAt, online, saveNonce, saveNow])

  const submitMachine = useMachine(confirmActionMachine, { tag: 'idle', error: null })
  const submitting = submitMachine.state.tag === 'working'
  const confirming = submitMachine.state.tag === 'confirming'
  const submitError = submitMachine.state.error

  const setAnswer = useCallback((questionId: string, value: QuizAnswerInput | undefined) => {
    if (submitting) return
    setSaveState('saving')
    setDraft((current) => (value === undefined ? Object.fromEntries(Object.entries(current).filter(([key]) => key !== questionId)) : { ...current, [questionId]: value }))
  }, [submitting])
  const clearAnswer = useCallback((questionId: string) => {
    if (submitting) return
    setSaveState('saving')
    setDraft((current) => ({ ...current, [questionId]: null }))
  }, [submitting])
  const retrySave = useCallback(() => {
    setSaveError(null)
    setSaveExpired(false)
    setSaveState('saving')
    setSaveNonce((nonce) => nonce + 1)
  }, [])

  const requestSubmit = useCallback(() => submitMachine.dispatch({ type: 'REQUEST' }), [submitMachine.dispatch])
  const cancelSubmit = useCallback(() => submitMachine.dispatch({ type: 'CANCEL' }), [submitMachine.dispatch])
  const clearSubmitError = useCallback(() => submitMachine.dispatch({ type: 'CLEAR_ERROR' }), [submitMachine.dispatch])

  const confirmSubmit = useCallback(async () => {
    if (submitting) return
    const run = submitMachine.beginEpoch()
    submitMachine.dispatch({ type: 'CONFIRM' })
    saveSeq.current += 1
    try {
      // Merge whatever never saved (offline edits, expired autosave) into the grade.
      const dirty = dirtyEntries(draft, saved)
      const graded = await quizApi.submit(attemptId, Object.keys(dirty).length > 0 ? { answers: dirty } : {}, newIdempotencyKey())
      if (!run.isCurrent()) return
      setSaved((current) => ({ ...current, ...dirty }))
      // Seed React Query cache directly so background explanation polls update the rendered result instead of being shadowed.
      client.setQueryData<AttemptResultDto>(quizResultKey(user.id, attemptId), graded)
      setJustSubmitted(true)
      submitMachine.dispatch({ type: 'SUCCEED' })
      void client.invalidateQueries({ queryKey: quizHistoryKey(user.id, quizId) })
      void client.invalidateQueries({ queryKey: quizAttemptKey(user.id, attemptId) })
    } catch (failure) {
      if (!run.isCurrent()) return
      submitMachine.dispatch({ type: 'FAIL', error: failure })
    }
  }, [submitting, submitMachine, draft, saved, attemptId, quizId, user.id, client])

  // The countdown ticks locally from the server deadline and stops once expired.
  const deadline = attempt && !submitted && !justSubmitted ? attemptDeadline(attempt) : null
  const deadlineMs = deadline ? Date.parse(deadline) : Number.NaN
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!Number.isFinite(deadlineMs)) return
    if (Date.now() >= deadlineMs) return
    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= deadlineMs) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [deadlineMs])

  const backToHistory = useCallback(() => closeQuizAttempt(), [closeQuizAttempt])

  return useMemo<QuizAttemptValue>(() => {
    const questions = attempt?.questions ?? []
    const hasUnsaved = Object.keys(dirtyEntries(draft, saved)).length > 0
    return {
      online,
      attempt,
      attemptStatus: { loading: attemptQuery.isPending, error: attemptQuery.isError ? attemptQuery.error : null, retry: () => void attemptQuery.refetch() },
      draft,
      setAnswer,
      clearAnswer,
      saveState: !online && (saveState === 'saving' || saveState === 'error' || hasUnsaved) ? 'offline' : saveState,
      savedAt,
      saveError,
      retrySave,
      saveExpired: isApiError(saveError, 'QUIZ_ATTEMPT_EXPIRED'),
      answered: countAnswered(questions, draft),
      total: questions.length,
      timeLeft: timeLeftCopy(deadline, now),
      confirming,
      requestSubmit,
      cancelSubmit,
      submitting,
      submitError,
      clearSubmitError,
      confirmSubmit,
      result,
      resultStatus: {
        loading: resultQuery.isPending,
        error: resultQuery.isError ? resultQuery.error : null,
        retry: () => void resultQuery.refetch(),
      },
      backToHistory,
    }
  }, [online, attempt, attemptQuery, draft, saved, setAnswer, clearAnswer, saveState, savedAt, saveError, retrySave, deadline, now, confirming, requestSubmit, cancelSubmit, submitting, submitError, clearSubmitError, confirmSubmit, result, resultQuery, backToHistory])
}

export type QuizTakerValue = {
  index: number
  question: AttemptDto['questions'][number] | null
  isFirst: boolean
  isLast: boolean
  goTo: (index: number) => void
  goBack: () => void
  /** Next question, or the submit confirm on the last one. */
  goNext: () => void
  /** Leave asks first when answers have not reached the server yet. */
  leaveOpen: boolean
  requestLeave: () => void
  cancelLeave: () => void
  confirmLeave: () => void
}

/** Which question is on screen, plus the keyboard: 1-9 / A-D pick, Enter goes on, Esc leaves. */
export function useQuizTaker(value: QuizAttemptValue): QuizTakerValue {
  const { attempt, draft, setAnswer, saveState, total, confirming, requestSubmit, backToHistory } = value
  const [rawIndex, setIndex] = useState(0)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const index = clampIndex(rawIndex, total)
  const question = attempt?.questions[index] ?? null
  const isLast = index >= total - 1

  const goTo = useCallback((next: number) => setIndex(clampIndex(next, total)), [total])
  const goBack = useCallback(() => setIndex(clampIndex(index - 1, total)), [index, total])
  const goNext = useCallback(() => {
    if (isLast) requestSubmit()
    else setIndex(clampIndex(index + 1, total))
  }, [isLast, index, total, requestSubmit])

  const unsaved = saveState === 'saving' || saveState === 'error' || saveState === 'offline'
  const requestLeave = useCallback(() => { if (unsaved) setLeaveOpen(true); else backToHistory() }, [unsaved, backToHistory])
  const cancelLeave = useCallback(() => setLeaveOpen(false), [])
  const confirmLeave = useCallback(() => { setLeaveOpen(false); backToHistory() }, [backToHistory])

  useEffect(() => {
    if (!question || confirming || leaveOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      const typing = tag === 'INPUT' && (target as HTMLInputElement).type === 'text' || tag === 'TEXTAREA' || tag === 'SELECT'
      if (event.key === 'Escape') { event.preventDefault(); requestLeave(); return }
      if (event.key === 'Enter') {
        if (tag === 'BUTTON' || tag === 'A' || tag === 'SELECT') return
        event.preventDefault(); goNext(); return
      }
      if (typing || !question || !isChoiceType(question.type)) return
      const count = question.type === 'TRUE_FALSE' ? 2 : (question.options ?? []).length
      const picked = optionIndexForKey(event.key, count, question.type)
      if (picked === null) return
      event.preventDefault()
      if (question.type === 'TRUE_FALSE') setAnswer(question.id, picked === 0)
      else {
        const option = question.options?.[picked]
        if (!option) return
        setAnswer(question.id, question.type === 'MULTIPLE_SELECT' ? toggleMultiSelect(draft[question.id], option.id) : option.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [question, confirming, leaveOpen, requestLeave, goNext, setAnswer, draft])

  return useMemo<QuizTakerValue>(() => ({ index, question, isFirst: index === 0, isLast, goTo, goBack, goNext, leaveOpen, requestLeave, cancelLeave, confirmLeave }),
    [index, question, isLast, goTo, goBack, goNext, leaveOpen, requestLeave, cancelLeave, confirmLeave])
}
