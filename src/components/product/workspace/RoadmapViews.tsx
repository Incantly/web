'use client'

import { AppIcon } from '../AppIcon'
import { useNavigation } from '@/hooks/use-navigation'
import {
  useRoadmapDetail,
  useRoadmapGenerate,
  type RoadmapGenerateValue,
} from '@/hooks/use-roadmaps'
import { apiErrorMessage } from '@/lib/api/errors'
import type { RoadmapLevel } from '@/lib/api/roadmaps'
import type { ArtifactScopeKind } from './artifactModel'
import { ROADMAP_LEVELS, ROADMAP_RETAIN_MAX } from './roadmapModel'
import { ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageFrame, PageHeading, buttonPrimary, buttonQuiet, buttonSecondary, inputClass, labelClass } from './ui'
import { Select } from '@/components/product/workspace/Select'

export function RoadmapView({ roadmapId }: { roadmapId: string }) {
  if (roadmapId === 'new') return <RoadmapGenerateScreen />
  return <RoadmapDetailScreen key={roadmapId} roadmapId={roadmapId} />
}

const SCOPE_KINDS: { kind: ArtifactScopeKind; label: string; help: string }[] = [
  { kind: 'NOTE', label: 'One note', help: 'Roadmap from a single note.' },
  { kind: 'SPACE', label: 'A Space', help: 'Roadmap from a Space’s notes and sources.' },
  { kind: 'SELECTED_SOURCES', label: 'Sources', help: 'Roadmap from sources you pick.' },
  { kind: 'LIBRARY', label: 'Everything', help: 'Roadmap from all your notes and sources.' },
]

function RoadmapGenerateScreen() {
  const value = useRoadmapGenerate()
  const { navigate } = useNavigation()
  const { online, readyRoadmapId, generation, generationOutcome } = value

  if (readyRoadmapId) {
    return <PageFrame>
      <PageHeading title="Roadmap ready" subtitle="Your milestones and schedule are ready to track." />
      <div className="mt-8">
        <EmptyState icon="checkCircle" title="Your roadmap is ready"
          body="Check off milestones as you progress, or replan anytime while keeping completed work."
          action={<button type="button" onClick={() => navigate(`roadmap:${readyRoadmapId}`)} className={buttonPrimary}>Open roadmap</button>} />
      </div>
    </PageFrame>
  }

  if (generation && generationOutcome === 'awaiting_clarification') {
    return <RoadmapClarificationScreen value={value} />
  }

  if (generation) {
    return <RoadmapProgressScreen value={value} />
  }

  return <PageFrame>
    <PageHeading title="New roadmap" subtitle="Set your goal, weekly pace, and material to build a structured milestone plan."
      actions={<button type="button" onClick={() => navigate('artifacts')} className={buttonSecondary}>All artifacts</button>} />
    {!online ? <div role="status" className="mt-6 rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">You’re offline. Reconnect to generate a roadmap.</div> : null}
    <RoadmapGenerateForm value={value} />
  </PageFrame>
}

function RoadmapClarificationScreen({ value }: { value: RoadmapGenerateValue }) {
  const {
    online, generation, clarificationAnswers, setClarificationAnswer,
    submitClarification, clarificationState, clarificationError, backToForm,
  } = value
  const questions = generation?.clarification?.questions ?? []
  const submitting = clarificationState === 'submitting'
  return <PageFrame>
    <PageHeading title="Quick clarification" subtitle="Answer these questions so we can tailor your roadmap pace and milestones."
      actions={<button type="button" onClick={backToForm} className={buttonSecondary}>Back to options</button>} />
    <form onSubmit={(e) => { e.preventDefault(); void submitClarification() }} className="mt-8 grid gap-5">
      {clarificationError ? <div role="alert" className="rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">{apiErrorMessage(clarificationError)}</div> : null}
      {questions.map((q) => <div key={q.id} className="rounded-xl border border-default bg-raised p-4">
        <label htmlFor={`clar-${q.id}`} className="block text-sm font-medium text-foreground">{q.prompt}</label>
        {q.options && q.options.length > 0 ? (
          <Select id={`clar-${q.id}`} value={clarificationAnswers[q.id] ?? ''} onChange={(e) => setClarificationAnswer(q.id, e.target.value)}
            className="mt-2 min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
            <option value="">Choose…</option>
            {q.options.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
          </Select>
        ) : (
          <input id={`clar-${q.id}`} type="text" value={clarificationAnswers[q.id] ?? ''} onChange={(e) => setClarificationAnswer(q.id, e.target.value)}
            placeholder="Your answer" className={`mt-2 ${inputClass}`} />
        )}
      </div>)}
      <div className="flex justify-end">
        <button type="submit" disabled={submitting || !online} className={buttonPrimary}>
          {submitting ? 'Continuing…' : 'Continue generation'}
        </button>
      </div>
    </form>
  </PageFrame>
}

function RoadmapProgressScreen({ value }: { value: RoadmapGenerateValue }) {
  const {
    online, generationStatus, generationOutcome, generationProgress, generationFailure,
    generating, cancelling, retryGenerate, cancelGeneration, backToForm,
  } = value
  const { navigate } = useNavigation()
  return <PageFrame>
    <PageHeading title="Building your roadmap" subtitle="Mapping concepts, prerequisites, and milestones from your material."
      actions={<span className="flex flex-wrap gap-2">
        <button type="button" onClick={backToForm} className={buttonSecondary}>Back to options</button>
        <button type="button" onClick={() => navigate('artifacts')} className={buttonQuiet}>All artifacts</button>
      </span>} />
    <div className="mt-8">
      {generationStatus.loading ? <ListSkeleton rows={2} label="Reading generation progress" />
        : generationStatus.error ? <ErrorState message={apiErrorMessage(generationStatus.error)} onRetry={generationStatus.retry} />
        : generationOutcome === 'canceled' ? <EmptyState icon="stop" title="Generation canceled" body="Nothing was published."
          action={<button type="button" onClick={() => void retryGenerate()} disabled={generating || !online} className={buttonPrimary}>Try again</button>} />
        : generationFailure ? <ErrorState message={apiErrorMessage(generationFailure)} onRetry={() => void retryGenerate()} />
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

function RoadmapGenerateForm({ value }: { value: RoadmapGenerateValue }) {
  const {
    online, scopeKind, setScopeKind, scope, setNoteId, setSpaceId, toggleSourceId,
    preferences, setPreferences, noteOptions, spaceOptions, sourceOptions,
    optionsStatus, scopeError, generate, generating, generateError, clearGenerateError,
  } = value
  const disabled = generating || !online || optionsStatus.loading
  return <div className="mt-8 grid gap-8">
    {generateError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(generateError)}</span>
      <button type="button" onClick={clearGenerateError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    <fieldset disabled={disabled}>
      <legend className="text-sm font-semibold text-foreground">What should the roadmap cover?</legend>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {SCOPE_KINDS.map((option) => <label key={option.kind} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-default bg-raised px-3.5 py-2.5 has-checked:border-button">
          <input type="radio" name="roadmap-scope" checked={scopeKind === option.kind} onChange={() => setScopeKind(option.kind)} className="mt-1 size-5 shrink-0 accent-button" />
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
      <legend className="text-sm font-semibold text-foreground">Goal & pace</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label htmlFor="rm-goal" className={labelClass}>Learning goal</label>
          <input id="rm-goal" type="text" value={preferences.goal} onChange={(e) => setPreferences({ goal: e.target.value })} placeholder="e.g. Learn SQL joins and indexing" className={inputClass} /></div>
        <div><label htmlFor="rm-title" className={labelClass}>Title (optional)</label>
          <input id="rm-title" type="text" value={preferences.title} onChange={(e) => setPreferences({ title: e.target.value })} placeholder="e.g. SQL Study Plan" className={inputClass} /></div>
        <div><label htmlFor="rm-level" className={labelClass}>Starting level</label>
          <Select id="rm-level" value={preferences.startingLevel} onChange={(e) => setPreferences({ startingLevel: e.target.value as RoadmapLevel })} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
            {ROADMAP_LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
          </Select></div>
        <div><label htmlFor="rm-hours" className={labelClass}>Hours per week (0.5–80)</label>
          <input id="rm-hours" type="number" step="0.5" min="0.5" max="80" value={preferences.hoursPerWeek} onChange={(e) => setPreferences({ hoursPerWeek: e.target.value })} className={inputClass} /></div>
        <div><label htmlFor="rm-deadline" className={labelClass}>Target date (optional)</label>
          <input id="rm-deadline" type="date" value={preferences.deadline} onChange={(e) => setPreferences({ deadline: e.target.value })} className={inputClass} /></div>
      </div>
    </fieldset>
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-default pt-6">
      <p className="text-sm text-muted">{scopeError ?? 'Leave goal or hours blank to answer in a quick clarification step.'}</p>
      <button type="button" onClick={() => void generate()} disabled={disabled || scopeError !== null} className={buttonPrimary}>
        <AppIcon name="sparkles" className="size-4" />{generating ? 'Starting…' : 'Generate roadmap'}
      </button>
    </div>
  </div>
}

function RoadmapDetailScreen({ roadmapId }: { roadmapId: string }) {
  const value = useRoadmapDetail(roadmapId)
  const {
    online, artifact, artifactStatus, roadmap, versionStatus, progressById, completion,
    savingMilestoneId, progressError, clearProgressError, toggleMilestone,
    retainedIds, toggleRetainedId, replanHours, setReplanHours, replanDeadline, setReplanDeadline,
    replanState, requestReplan, cancelReplan, confirmReplan, replanError, replanProgress, backToArtifacts,
  } = value

  if (artifactStatus.loading || versionStatus.loading) {
    return <PageFrame>
      <PageHeading title="Roadmap" actions={<button type="button" onClick={backToArtifacts} className={buttonSecondary}>All artifacts</button>} />
      <div className="mt-8"><ListSkeleton rows={4} label="Loading roadmap" /></div>
    </PageFrame>
  }
  if (artifactStatus.error || versionStatus.error || !roadmap) {
    return <PageFrame>
      <PageHeading title={artifact?.title ?? 'Roadmap'} actions={<button type="button" onClick={backToArtifacts} className={buttonSecondary}>All artifacts</button>} />
      <div className="mt-8"><ErrorState message={apiErrorMessage(artifactStatus.error ?? versionStatus.error)} onRetry={versionStatus.retry} /></div>
    </PageFrame>
  }

  return <PageFrame>
    <PageHeading
      title={roadmap.preferences.title || artifact?.title || 'Roadmap'}
      subtitle={`${roadmap.goal} · ${completion.done} of ${completion.total} milestones complete (${completion.percent}%)`}
      actions={<button type="button" onClick={backToArtifacts} className={buttonSecondary}>All artifacts</button>}
    />
    {roadmap.timeline ? <p className="mt-4 text-sm text-muted">
      Schedule: {roadmap.timeline.startDate} → {roadmap.timeline.endDate} · {roadmap.timeline.totalHours}h total ({roadmap.preferences.hoursPerWeek}h/wk)
    </p> : null}
    {progressError ? <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1">{apiErrorMessage(progressError)}</span>
      <button type="button" onClick={clearProgressError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    <ol className="mt-6 grid gap-4">
      {roadmap.milestones.map((milestone, index) => {
        const prog = progressById[milestone.id]
        const done = prog?.status === 'DONE'
        const saving = savingMilestoneId === milestone.id
        const retained = retainedIds.includes(milestone.id)
        return <li key={milestone.id} className="rounded-[1.15rem] border border-default bg-raised p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                Milestone {index + 1} · {milestone.effortHours}h{milestone.schedule ? ` · ${milestone.schedule.startDate} – ${milestone.schedule.dueDate}` : ''}
              </p>
              <h2 className="mt-1 text-base font-semibold text-foreground">{milestone.title}</h2>
            </div>
            <button type="button" onClick={() => void toggleMilestone(milestone.id)} disabled={saving || !online}
              className={done ? buttonSecondary : buttonPrimary}>
              <AppIcon name={done ? 'checkCircle' : 'check'} className="size-4" />
              {saving ? 'Saving…' : done ? 'Completed' : 'Mark done'}
            </button>
          </div>
          {milestone.checkpoints.length > 0 ? <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-foreground">
            {milestone.checkpoints.map((cp, i) => <li key={i}>{cp}</li>)}
          </ul> : null}
          <p className="mt-3 text-xs text-muted">Completion evidence: {milestone.completionEvidence}</p>
          <label className="mt-3 flex min-h-11 w-fit cursor-pointer items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={retained} onChange={() => toggleRetainedId(milestone.id)} className="size-4 accent-button" />
            Keep this milestone when replanning
          </label>
        </li>
      })}
    </ol>
    <section aria-labelledby="roadmap-replan-heading" className="mt-10 rounded-[1.15rem] border border-default bg-surface p-5">
      <h2 id="roadmap-replan-heading" className="text-sm font-semibold text-foreground">Replan roadmap</h2>
      <p className="mt-1 text-sm text-muted">Adjust your pace or target date. Up to {ROADMAP_RETAIN_MAX} checked milestones keep their progress.</p>
      {replanProgress ? <p role="status" className="mt-3 text-sm text-muted">{replanProgress}</p> : null}
      {replanError ? <p role="alert" className="mt-3 text-sm text-danger">{apiErrorMessage(replanError)}</p> : null}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="replan-hours" className={labelClass}>New hours / week (optional)</label>
          <input id="replan-hours" type="number" step="0.5" min="0.5" max="80" value={replanHours} onChange={(e) => setReplanHours(e.target.value)} placeholder={String(roadmap.preferences.hoursPerWeek)} className={inputClass} /></div>
        <div><label htmlFor="replan-deadline" className={labelClass}>New target date (optional)</label>
          <input id="replan-deadline" type="date" value={replanDeadline} onChange={(e) => setReplanDeadline(e.target.value)} className={inputClass} /></div>
      </div>
      <div className="mt-4 flex justify-end">
        <button type="button" onClick={requestReplan} disabled={!online || replanState === 'working'} className={buttonSecondary}>
          <AppIcon name="sparkles" className="size-4" />Replan ({retainedIds.length} retained)
        </button>
      </div>
      <ConfirmDialog
        open={replanState === 'confirming'}
        onClose={cancelReplan}
        onConfirm={() => void confirmReplan()}
        title="Replan this roadmap?"
        body={`Creates a new roadmap version while preserving ${retainedIds.length} retained ${retainedIds.length === 1 ? 'milestone' : 'milestones'} and their progress.`}
        confirmLabel="Replan roadmap"
      />
    </section>
  </PageFrame>
}
