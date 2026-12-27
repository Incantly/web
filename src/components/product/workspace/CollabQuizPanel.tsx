'use client'

import { useEffect, useMemo, useState } from 'react'
import { AppIcon } from '../AppIcon'
import { UserAvatar } from './UserAvatar'
import { apiErrorMessage } from '../../../lib/api/errors'
import {
  createStudySession,
  endStudySession,
  getStudySessionResults,
  joinStudySessionAttempt,
  listArtifactStudySessions,
  type StudySessionDto,
  type StudySessionResultsDto,
} from '../../../lib/api/collabStudy'
import {
  EmptyState,
  ListSkeleton,
  buttonPrimary,
  buttonSecondary,
  inputClass,
} from './ui'

interface CollabQuizSessionsProps {
  quizId: string
  sessions: StudySessionDto[]
  loading: boolean
  busy: boolean
  error: string | null
  onStartGroupQuiz: () => void
  onStartTimedTest: (minutes: number) => void
  onRefresh: () => Promise<void>
  onOpenAttempt: (attemptId: string) => void
}

/**
 * Native Incantly-styled Group Sessions tab content: matches `QuizHistoryScreen`'s
 * `divide-y divide-default border-y border-default` rows, `EmptyState`, and monochrome tokens.
 */
export function CollabQuizSessions({
  sessions,
  loading,
  busy,
  error,
  onStartGroupQuiz,
  onStartTimedTest,
  onRefresh,
  onOpenAttempt,
}: CollabQuizSessionsProps) {
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)
  const [results, setResults] = useState<StudySessionResultsDto | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [testMinutes, setTestMinutes] = useState('15')
  const [showTimerPicker, setShowTimerPicker] = useState(false)

  useEffect(() => {
    if (!selectedSessionId && sessions.length > 0) {
      setSelectedSessionId(sessions[0]!.id)
    }
  }, [sessions, selectedSessionId])

  useEffect(() => {
    if (!selectedSessionId) {
      setResults(null)
      return
    }
    let active = true
    const loadResults = () => {
      getStudySessionResults(selectedSessionId)
        .then((res) => {
          if (active) setResults(res)
        })
        .catch(() => {})
    }
    loadResults()
    const timer = setInterval(loadResults, 4000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [selectedSessionId])

  const questionBreakdown = useMemo(() => {
    if (!results?.canReveal) return []
    const byQuestion = new Map<
      string,
      Array<{ user: { id: string; name: string; avatarUrl: string | null }; correct: boolean }>
    >()
    for (const p of results.participants ?? []) {
      if (!p.grading || typeof p.grading !== 'object') continue
      for (const [qId, outcome] of Object.entries(p.grading)) {
        const list = byQuestion.get(qId) ?? []
        list.push({ user: p.user, correct: Boolean(outcome?.correct) })
        byQuestion.set(qId, list)
      }
    }
    return Array.from(byQuestion.entries()).map(([questionId, entries]) => ({
      questionId,
      correctCount: entries.filter((e) => e.correct).length,
      totalSubmitted: entries.length,
      entries,
    }))
  }, [results])

  const handleJoin = async (sessionId: string) => {
    if (actionBusy) return
    setActionBusy(true)
    setActionError(null)
    try {
      const joined = await joinStudySessionAttempt(sessionId)
      onOpenAttempt(joined.attempt.id)
    } catch (err) {
      setActionError(apiErrorMessage(err))
    } finally {
      setActionBusy(false)
    }
  }

  const handleEnd = async (sessionId: string) => {
    if (actionBusy) return
    setActionBusy(true)
    setActionError(null)
    try {
      await endStudySession(sessionId)
      await onRefresh()
      const res = await getStudySessionResults(sessionId)
      setResults(res)
    } catch (err) {
      setActionError(apiErrorMessage(err))
    } finally {
      setActionBusy(false)
    }
  }

  const combinedError = error ?? actionError

  if (loading) return <ListSkeleton rows={3} label="Loading group sessions" />

  return (
    <div className="space-y-6">
      {combinedError ? (
        <div role="alert" className="rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
          {combinedError}
        </div>
      ) : null}

      {showTimerPicker ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-default bg-surface px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-foreground">
            <AppIcon name="clock" className="size-4 text-muted" />
            <span>Timed test duration</span>
            <input
              type="number"
              min={1}
              max={240}
              value={testMinutes}
              onChange={(e) => setTestMinutes(e.target.value)}
              aria-label="Timed test duration in minutes"
              className={`${inputClass} h-9 w-20 px-2.5 text-sm`}
            />
            <span className="text-muted">minutes</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowTimerPicker(false)}
              className={buttonSecondary}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setShowTimerPicker(false)
                onStartTimedTest(Math.max(1, Math.min(240, Number(testMinutes) || 15)))
              }}
              className={buttonPrimary}
            >
              {busy ? 'Starting…' : 'Start timed test'}
            </button>
          </div>
        </div>
      ) : null}

      {sessions.length === 0 ? (
        <EmptyState
          icon="checkCircle"
          title="No group sessions yet"
          body="Start a group quiz or timed test. Everyone gets a fresh, unanswered attempt, and answers stay hidden until you submit."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onStartGroupQuiz}
                className={buttonPrimary}
              >
                {busy ? 'Starting…' : 'Start group quiz'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowTimerPicker(true)}
                className={buttonSecondary}
              >
                Timed test
              </button>
            </div>
          }
        />
      ) : (
        <>
          <ul className="divide-y divide-default border-y border-default">
            {sessions.map((s, idx) => {
              const selected = s.id === selectedSessionId
              const isLive = s.status === 'ACTIVE'
              return (
                <li
                  key={s.id}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-2 py-3 transition-colors ${
                    selected ? 'bg-surface/60 -mx-3 px-3 rounded-xl' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSessionId(s.id)}
                    className="flex min-w-0 flex-1 basis-48 items-center gap-3 text-left"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-muted">
                      <AppIcon name={s.kind === 'TEST' ? 'clock' : 'checkCircle'} className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                        <span className="truncate">
                          {s.kind === 'TEST' ? 'Timed group test' : 'Group quiz'} #{sessions.length - idx}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            isLive
                              ? 'bg-added-surface text-added'
                              : 'bg-surface text-muted'
                          }`}
                        >
                          {isLive ? 'Live' : 'Ended'}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        Everyone starts fresh · Answers unlock after you submit
                      </span>
                    </span>
                  </button>
                  <div className="flex shrink-0 items-center gap-2">
                    {isLive ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleJoin(s.id)}
                        className={selected ? buttonPrimary : buttonSecondary}
                      >
                        {results && results.session.id === s.id
                          ? results.myState === 'SUBMITTED'
                            ? 'View result'
                            : results.myState === 'IN_PROGRESS'
                              ? 'Resume'
                              : 'Take quiz'
                          : 'Take quiz'}
                      </button>
                    ) : null}
                    {isLive && selected ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleEnd(s.id)}
                        className={buttonSecondary}
                      >
                        End
                      </button>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>

          {results ? (
            <GroupResultsSection results={results} questionBreakdown={questionBreakdown} />
          ) : null}
        </>
      )}
    </div>
  )
}

function GroupResultsSection({
  results,
  questionBreakdown,
}: {
  results: StudySessionResultsDto
  questionBreakdown: Array<{
    questionId: string
    correctCount: number
    totalSubmitted: number
    entries: Array<{
      user: { id: string; name: string; avatarUrl: string | null }
      correct: boolean
    }>
  }>
}) {
  return (
    <section aria-label="Group results" className="space-y-5 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-subtle">
          Participants · {(results.participants ?? []).length}
        </h2>
        <span className="text-xs text-muted">
          {results.canReveal
            ? 'Results unlocked'
            : 'Submit your attempt to see everyone’s answers'}
        </span>
      </div>

      {(results.participants ?? []).length === 0 ? (
        <p className="text-sm text-muted">
          No one has started yet. Click Take quiz to begin your fresh attempt.
        </p>
      ) : (
        <ul className="divide-y divide-default border-y border-default">
          {(results.participants ?? []).map((p) => (
            <li key={p.attemptId} className="flex items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar
                  seed={p.user.id}
                  name={p.user.name}
                  imageUrl={p.user.avatarUrl}
                  sizeClassName="size-8"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{p.user.name}</p>
                  <p className="text-xs text-muted">
                    {p.state === 'SUBMITTED'
                      ? results.canReveal && p.score !== null && p.maxScore !== null
                        ? `${p.score} of ${p.maxScore} points`
                        : 'Submitted · waiting for your submission'
                      : 'Taking quiz…'}
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  p.state === 'SUBMITTED'
                    ? 'bg-added-surface text-added'
                    : 'bg-surface text-muted'
                }`}
              >
                {p.state === 'SUBMITTED' ? 'Submitted' : 'In progress'}
              </span>
            </li>
          ))}
        </ul>
      )}

      {results.canReveal && questionBreakdown.length > 0 ? (
        <div className="space-y-3 pt-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-subtle">
            Question breakdown
          </h3>
          <ol className="divide-y divide-default border-y border-default">
            {questionBreakdown.map((q, idx) => (
              <li key={q.questionId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-foreground">Question {idx + 1}</span>
                  <span className="text-xs text-muted">
                    {q.correctCount} of {q.totalSubmitted} correct
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {q.entries.map((entry) => (
                    <span
                      key={entry.user.id}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                        entry.correct
                          ? 'bg-added-surface text-added'
                          : 'bg-danger-surface text-danger'
                      }`}
                    >
                      <UserAvatar
                        seed={entry.user.id}
                        name={entry.user.name}
                        imageUrl={entry.user.avatarUrl}
                        sizeClassName="size-4"
                      />
                      <span>{entry.user.name}</span>
                      <span aria-label={entry.correct ? 'Correct' : 'Incorrect'}>
                        {entry.correct ? '✓' : '✕'}
                      </span>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  )
}

/**
 * Compact group-results block shown below your personal score on `QuizResultScreen`
 * ONLY when this quiz has an active or completed group session.
 */
export function CollabQuizResultSummary({ quizId }: { quizId: string }) {
  const [results, setResults] = useState<StudySessionResultsDto | null>(null)

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setInterval> | null = null
    listArtifactStudySessions(quizId)
      .then((res) => {
        const latest = (res.sessions ?? [])[0]
        if (!active || !latest) return
        const poll = () => {
          getStudySessionResults(latest.id)
            .then((r) => {
              if (active) setResults(r)
            })
            .catch(() => {})
        }
        poll()
        timer = setInterval(poll, 4000)
      })
      .catch(() => {})
    return () => {
      active = false
      if (timer) clearInterval(timer)
    }
  }, [quizId])

  const questionBreakdown = useMemo(() => {
    if (!results?.canReveal) return []
    const byQuestion = new Map<
      string,
      Array<{ user: { id: string; name: string; avatarUrl: string | null }; correct: boolean }>
    >()
    for (const p of results.participants ?? []) {
      if (!p.grading || typeof p.grading !== 'object') continue
      for (const [qId, outcome] of Object.entries(p.grading)) {
        const list = byQuestion.get(qId) ?? []
        list.push({ user: p.user, correct: Boolean(outcome?.correct) })
        byQuestion.set(qId, list)
      }
    }
    return Array.from(byQuestion.entries()).map(([questionId, entries]) => ({
      questionId,
      correctCount: entries.filter((e) => e.correct).length,
      totalSubmitted: entries.length,
      entries,
    }))
  }, [results])

  if (!results || (results.participants ?? []).length === 0) return null

  return (
    <div className="mt-8 rounded-[1.4rem] border border-default bg-raised p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-display text-xl text-foreground">Group results</h2>
        <span className="text-xs text-muted">
          {results.session.kind === 'TEST' ? 'Timed test' : 'Group quiz'}
        </span>
      </div>
      <GroupResultsSection results={results} questionBreakdown={questionBreakdown} />
    </div>
  )
}

export function useQuizGroupSessions(quizId: string) {
  const [sessions, setSessions] = useState<StudySessionDto[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = async () => {
    try {
      const res = await listArtifactStudySessions(quizId)
      setSessions(res.sessions ?? [])
    } catch {
      // Ignore if not shared/accessible
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [quizId])

  const startSession = async (kind: 'QUIZ' | 'TEST', durationMinutes?: number) => {
    if (busy) return null
    setBusy(true)
    setError(null)
    try {
      const created = await createStudySession({
        artifactId: quizId,
        kind,
        mode: 'LIVE',
        revealPolicy: 'ON_END',
        durationMinutes,
      })
      await refresh()
      return created
    } catch (err) {
      setError(apiErrorMessage(err))
      return null
    } finally {
      setBusy(false)
    }
  }

  return { sessions, loading, busy, error, refresh, startSession }
}
