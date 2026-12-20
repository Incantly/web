'use client'

import { AppIcon } from '../AppIcon'
import { useNavigation } from '@/hooks/use-navigation'
import {
  useLessonPlanDetail,
  useLessonPlanGenerate,
  type LessonPlanGenerateValue,
} from '@/hooks/use-lesson-plans'
import { apiErrorMessage } from '@/lib/api/errors'
import type { LearnerLevel } from '@/lib/api/lessonPlans'
import type { ArtifactScopeKind } from './artifactModel'
import {
  ACTIVITY_KINDS,
  ASSESSMENT_KINDS,
  LEARNER_LEVELS,
  LESSON_COUNT_MAX,
  LESSON_COUNT_MIN,
  LESSON_TOTAL_MINUTES_MAX,
  LESSON_TOTAL_MINUTES_MIN,
  activityKindLabel,
  assessmentKindLabel,
} from './lessonPlanModel'
import { ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageFrame, PageHeading, buttonPrimary, buttonQuiet, buttonSecondary, inputClass, labelClass } from './ui'
import { Select } from '@/components/product/workspace/Select'

export function LessonPlanView({ lessonPlanId }: { lessonPlanId: string }) {
  if (lessonPlanId === 'new') return <LessonPlanGenerateScreen />
  return <LessonPlanDetailScreen key={lessonPlanId} lessonPlanId={lessonPlanId} />
}

const SCOPE_KINDS: { kind: ArtifactScopeKind; label: string; help: string }[] = [
  { kind: 'NOTE', label: 'One note', help: 'Lesson plan from a single note.' },
  { kind: 'SPACE', label: 'A Space', help: 'Lesson plan from a Space’s notes and sources.' },
  { kind: 'SELECTED_SOURCES', label: 'Sources', help: 'Lesson plan from sources you pick.' },
  { kind: 'LIBRARY', label: 'Everything', help: 'Lesson plan from all your notes and sources.' },
]

function LessonPlanGenerateScreen() {
  const value = useLessonPlanGenerate()
  const { navigate } = useNavigation()
  const { online, readyLessonPlanId, generation } = value

  if (readyLessonPlanId) {
    return <PageFrame>
      <PageHeading title="Lesson plan ready" subtitle="Your lessons, activities, and assessments are ready." />
      <div className="mt-8">
        <EmptyState icon="checkCircle" title="Your lesson plan is ready"
          body="Review each lesson’s timing, activities, and assessments, or replace individual lessons."
          action={<button type="button" onClick={() => navigate(`lesson:${readyLessonPlanId}`)} className={buttonPrimary}>Open lesson plan</button>} />
      </div>
    </PageFrame>
  }

  if (generation) {
    return <LessonPlanProgressScreen value={value} />
  }

  return <PageFrame>
    <PageHeading title="New lesson plan" subtitle="Set your objectives, pacing, and activities to generate a structured curriculum."
      actions={<button type="button" onClick={() => navigate('artifacts')} className={buttonSecondary}>All artifacts</button>} />
    {!online ? <div role="status" className="mt-6 rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">You’re offline. Reconnect to generate a lesson plan.</div> : null}
    <LessonPlanGenerateForm value={value} />
  </PageFrame>
}

function LessonPlanProgressScreen({ value }: { value: LessonPlanGenerateValue }) {
  const {
    online, generationStatus, generationOutcome, generationProgress, generationFailure,
    generating, resuming, cancelling, retryGenerate, resumeGeneration, cancelGeneration, backToForm,
  } = value
  const { navigate } = useNavigation()
  return <PageFrame>
    <PageHeading title="Building your lesson plan" subtitle="Outlining and generating each lesson with grounded activities."
      actions={<span className="flex flex-wrap gap-2">
        <button type="button" onClick={backToForm} className={buttonSecondary}>Back to options</button>
        <button type="button" onClick={() => navigate('artifacts')} className={buttonQuiet}>All artifacts</button>
      </span>} />
    <div className="mt-8">
      {generationStatus.loading ? <ListSkeleton rows={2} label="Reading generation progress" />
        : generationStatus.error ? <ErrorState message={apiErrorMessage(generationStatus.error)} onRetry={generationStatus.retry} />
        : generationOutcome === 'canceled' ? <EmptyState icon="stop" title="Generation canceled" body="Nothing was published."
          action={<button type="button" onClick={() => void retryGenerate()} disabled={generating || !online} className={buttonPrimary}>Try again</button>} />
        : generationFailure ? <div className="grid gap-4">
          <ErrorState message={apiErrorMessage(generationFailure)} onRetry={() => void retryGenerate()} />
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void resumeGeneration()} disabled={resuming || !online} className={buttonPrimary}>{resuming ? 'Resuming…' : 'Resume failed lessons'}</button>
            <button type="button" onClick={() => void retryGenerate()} disabled={generating || !online} className={buttonSecondary}>Start fresh</button>
          </div>
        </div>
        : <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-[1.15rem] border border-default bg-raised p-5">
          <span className="min-w-0">
            <span className="block text-base font-medium text-foreground">{generationProgress ?? 'Starting…'}</span>
            <span className="mt-0.5 block text-sm text-muted">Safe to leave — generation continues in the background.</span>
          </span>
          <button type="button" onClick={() => void cancelGeneration()} disabled={cancelling || !online} className={buttonSecondary}>
            <AppIcon name="stop" className="size-4" />{cancelling ? 'Canceling…' : 'Cancel'}
          </button>
        </div>}
    </div>
  </PageFrame>
}

function LessonPlanGenerateForm({ value }: { value: LessonPlanGenerateValue }) {
  const {
    online, scopeKind, setScopeKind, scope, setNoteId, setSpaceId, toggleSourceId,
    preferences, setPreferences, toggleActivityKind, toggleAssessmentKind,
    noteOptions, spaceOptions, sourceOptions, optionsStatus, formError,
    generate, generating, generateError, clearGenerateError,
  } = value
  const disabled = generating || !online || optionsStatus.loading
  return <div className="mt-8 grid gap-8">
    {generateError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(generateError)}</span>
      <button type="button" onClick={clearGenerateError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    <fieldset disabled={disabled}>
      <legend className="text-sm font-semibold text-foreground">What should the lesson plan cover?</legend>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {SCOPE_KINDS.map((option) => <label key={option.kind} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-default bg-raised px-3.5 py-2.5 has-checked:border-button">
          <input type="radio" name="lesson-scope" checked={scopeKind === option.kind} onChange={() => setScopeKind(option.kind)} className="mt-1 size-5 shrink-0 accent-button" />
          <span className="min-w-0"><span className="block text-base text-foreground">{option.label}</span><span className="block text-sm text-muted">{option.help}</span></span>
        </label>)}
      </div>
      <div className="mt-4">
        {scope.kind === 'NOTE' ? <Select aria-label="Note" value={scope.noteId} onChange={(e) => setNoteId(e.target.value)} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
          <option value="">Choose a note…</option>
          {noteOptions.map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}
        </Select>
          : scope.kind === 'SPACE' ? <Select aria-label="Space" value={scope.spaceId} onChange={(e) => setSpaceId(e.target.value)} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
            <option value="">Choose a Space…</option>
            {spaceOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          : scope.kind === 'SELECTED_SOURCES' ? <ul className="grid gap-1">
            {sourceOptions.map((s) => <li key={s.id}><label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface">
              <input type="checkbox" checked={scope.sourceIds.includes(s.id)} onChange={() => toggleSourceId(s.id)} className="size-5 shrink-0 accent-button" />
              <span className="min-w-0 truncate text-base text-foreground">{s.title}</span>
            </label></li>)}
          </ul>
          : <p className="rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">Covers all your notes and ready sources.</p>}
      </div>
    </fieldset>
    <fieldset disabled={disabled} className="grid gap-4">
      <legend className="text-sm font-semibold text-foreground">Objectives & structure</legend>
      <div>
        <label htmlFor="lp-objectives" className={labelClass}>Learning objectives (1–12, one per line)</label>
        <textarea id="lp-objectives" rows={4} value={preferences.objectivesText}
          onChange={(e) => setPreferences({ objectivesText: e.target.value })}
          placeholder={'Explain DNS record types\nTrace recursive DNS resolution'}
          className="w-full rounded-xl border border-default bg-surface p-3 text-base text-foreground placeholder:text-subtle focus-visible:border-button focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-button/15" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="lp-title" className={labelClass}>Title (optional)</label>
          <input id="lp-title" type="text" value={preferences.title} onChange={(e) => setPreferences({ title: e.target.value })} placeholder="e.g. DNS Fundamentals" className={inputClass} /></div>
        <div><label htmlFor="lp-level" className={labelClass}>Learner level</label>
          <Select id="lp-level" value={preferences.learnerLevel} onChange={(e) => setPreferences({ learnerLevel: e.target.value as LearnerLevel })} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
            {LEARNER_LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
          </Select></div>
        <div><label htmlFor="lp-sizing" className={labelClass}>Size by</label>
          <Select id="lp-sizing" value={preferences.sizingMode} onChange={(e) => setPreferences({ sizingMode: e.target.value as 'lessons' | 'minutes' })} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
            <option value="lessons">Number of lessons</option>
            <option value="minutes">Total minutes</option>
          </Select></div>
        {preferences.sizingMode === 'lessons' ? (
          <div><label htmlFor="lp-count" className={labelClass}>Lessons ({LESSON_COUNT_MIN}–{LESSON_COUNT_MAX})</label>
            <input id="lp-count" type="number" min={LESSON_COUNT_MIN} max={LESSON_COUNT_MAX} value={preferences.lessonCount}
              onChange={(e) => setPreferences({ lessonCount: Number(e.target.value) })} className={inputClass} /></div>
        ) : (
          <div><label htmlFor="lp-minutes" className={labelClass}>Total minutes ({LESSON_TOTAL_MINUTES_MIN}–{LESSON_TOTAL_MINUTES_MAX})</label>
            <input id="lp-minutes" type="number" min={LESSON_TOTAL_MINUTES_MIN} max={LESSON_TOTAL_MINUTES_MAX} value={preferences.totalMinutes}
              onChange={(e) => setPreferences({ totalMinutes: Number(e.target.value) })} className={inputClass} /></div>
        )}
      </div>
      <fieldset>
        <legend className={labelClass}>Preferred activities</legend>
        <div className="mt-2 grid gap-1 sm:grid-cols-3">
          {ACTIVITY_KINDS.map((kind) => <label key={kind.value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 py-1 hover:bg-surface">
            <input type="checkbox" checked={preferences.activityPreferences.includes(kind.value)} onChange={() => toggleActivityKind(kind.value)} className="size-5 shrink-0 accent-button" />
            <span className="text-sm text-foreground">{kind.label}</span>
          </label>)}
        </div>
      </fieldset>
      <fieldset>
        <legend className={labelClass}>Assessments</legend>
        <label className="mt-1 flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-xl px-2 py-1">
          <input type="checkbox" checked={preferences.assessmentPerLesson} onChange={(e) => setPreferences({ assessmentPerLesson: e.target.checked })} className="size-5 shrink-0 accent-button" />
          <span className="text-sm text-foreground">Include assessment in each lesson</span>
        </label>
        <div className="mt-1 grid gap-1 sm:grid-cols-3">
          {ASSESSMENT_KINDS.map((kind) => <label key={kind.value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 py-1 hover:bg-surface">
            <input type="checkbox" checked={preferences.assessmentKinds.includes(kind.value)} onChange={() => toggleAssessmentKind(kind.value)} className="size-5 shrink-0 accent-button" />
            <span className="text-sm text-foreground">{kind.label}</span>
          </label>)}
        </div>
      </fieldset>
    </fieldset>
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-default pt-6">
      <p className="text-sm text-muted">{formError ?? 'Ready when you are.'}</p>
      <button type="button" onClick={() => void generate()} disabled={disabled || formError !== null} className={buttonPrimary}>
        <AppIcon name="sparkles" className="size-4" />{generating ? 'Starting…' : 'Generate lesson plan'}
      </button>
    </div>
  </div>
}

function LessonPlanDetailScreen({ lessonPlanId }: { lessonPlanId: string }) {
  const value = useLessonPlanDetail(lessonPlanId)
  const {
    online, artifact, artifactStatus, lessonPlan, versionStatus,
    regenState, regenTarget, requestRegen, cancelRegen, confirmRegen, regenError, regenProgress, backToArtifacts,
  } = value

  if (artifactStatus.loading || versionStatus.loading) {
    return <PageFrame>
      <PageHeading title="Lesson plan" actions={<button type="button" onClick={backToArtifacts} className={buttonSecondary}>All artifacts</button>} />
      <div className="mt-8"><ListSkeleton rows={4} label="Loading lesson plan" /></div>
    </PageFrame>
  }
  if (artifactStatus.error || versionStatus.error || !lessonPlan) {
    return <PageFrame>
      <PageHeading title={artifact?.title ?? 'Lesson plan'} actions={<button type="button" onClick={backToArtifacts} className={buttonSecondary}>All artifacts</button>} />
      <div className="mt-8"><ErrorState message={apiErrorMessage(artifactStatus.error ?? versionStatus.error)} onRetry={versionStatus.retry} /></div>
    </PageFrame>
  }

  return <PageFrame>
    <PageHeading
      title={lessonPlan.title}
      subtitle={`${lessonPlan.lessons.length} lessons · ${lessonPlan.totalMinutes} min total`}
      actions={<button type="button" onClick={backToArtifacts} className={buttonSecondary}>All artifacts</button>}
    />
    {lessonPlan.objectives.length > 0 ? <section aria-label="Learning objectives" className="mt-6 rounded-[1.15rem] border border-default bg-raised p-5">
      <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Objectives</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
        {lessonPlan.objectives.map((obj) => <li key={obj.id}>{obj.text}</li>)}
      </ul>
    </section> : null}
    {regenProgress ? <p role="status" className="mt-4 rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">{regenProgress}</p> : null}
    {regenError ? <div role="alert" className="mt-4 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">{apiErrorMessage(regenError)}</div> : null}
    <ol className="mt-6 grid gap-6">
      {lessonPlan.lessons.map((lesson, index) => <li key={lesson.id} className="rounded-[1.15rem] border border-default bg-raised p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Lesson {index + 1} · {lesson.estimatedMinutes} min</p>
            <h2 className="mt-1 text-base font-semibold text-foreground">{lesson.title}</h2>
          </div>
          <button type="button" onClick={() => requestRegen({ lessonId: lesson.id, label: lesson.title })} disabled={!online || regenState === 'working'} className={buttonQuiet}>
            <AppIcon name="sparkles" className="size-4" />Regenerate lesson
          </button>
        </div>
        <p className="mt-3 whitespace-pre-line text-sm leading-6 text-foreground">{lesson.instruction}</p>
        {lesson.activities.length > 0 ? <div className="mt-4 grid gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Activities</p>
          {lesson.activities.map((activity) => <div key={activity.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-surface p-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-muted">{activityKindLabel(activity.kind)} · {activity.minutes} min</p>
              <p className="mt-0.5 text-sm font-medium text-foreground">{activity.title}</p>
              <p className="mt-1 text-sm text-muted">{activity.description}</p>
            </div>
            <button type="button" onClick={() => requestRegen({ lessonId: lesson.id, activityId: activity.id, label: activity.title })} disabled={!online || regenState === 'working'} className={buttonQuiet}>
              Replace
            </button>
          </div>)}
        </div> : null}
        {lesson.assessment ? <div className="mt-4 rounded-xl bg-surface p-3.5">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Assessment · {assessmentKindLabel(lesson.assessment.kind)}</p>
          <p className="mt-1 text-sm text-foreground">{lesson.assessment.prompt}</p>
        </div> : null}
      </li>)}
    </ol>
    <ConfirmDialog
      open={regenState === 'confirming'}
      onClose={cancelRegen}
      onConfirm={() => void confirmRegen()}
      title={regenTarget ? `Replace “${regenTarget.label}”?` : 'Replace item?'}
      body="Rewrites only the selected unit into a new immutable version while keeping every other lesson intact."
      confirmLabel="Replace"
    />
  </PageFrame>
}
