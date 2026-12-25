'use client'

import { useState } from 'react'
import { AppIcon, type IconName } from '../AppIcon'
import { useInView } from '@/hooks/use-in-view'
import { useNavigation } from '@/hooks/use-navigation'
import {
  useRoadmapDetail,
  useRoadmapGenerate,
  useRoadmapLesson,
  type RoadmapDetailValue,
  type RoadmapGenerateValue,
  type RoadmapLessonValue,
} from '@/hooks/use-roadmaps'
import { apiErrorMessage } from '@/lib/api/errors'
import type { RoadmapLevel } from '@/lib/api/roadmaps'
import type { ArtifactScopeKind } from './artifactModel'
import { ROADMAP_LEVELS, ROADMAP_RETAIN_MAX, lessonPhase, pathSections, roadmapProgressLabel, sectionEyebrow, toReadItems, toReadLabel, upNextSectionId, type PathNode, type PathNodeKind, type PathSection } from './roadmapModel'
import { ActionMenu, ConfirmDialog, Dialog, EmptyState, ErrorState, ListSkeleton, PageFrame, PageHeading, buttonPrimary, buttonQuiet, buttonSecondary, inputClass, labelClass } from './ui'
import { Select } from '@/components/product/workspace/Select'
import { SidePanel } from './sidePanel'
import { LiveText } from './LiveText'
import { RoadmapPathSkeleton } from '../SessionGate'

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
      actions={<button type="button" onClick={() => navigate('home')} className={buttonSecondary}>Back</button>} />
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
        <button type="button" onClick={() => navigate('home')} className={buttonQuiet}>Back</button>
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
    selectedMilestoneId, selectMilestone, goBack,
  } = value
  const lessonValue = useRoadmapLesson(roadmapId, selectedMilestoneId)
  // One element's own open state each: the open button's card, the lesson drawer, the replan dialog.
  const [openNode, setOpenNode] = useState<string | null>(null)
  const [lessonOpen, setLessonOpen] = useState(false)
  const [replanOpen, setReplanOpen] = useState(false)
  const [currentRef, currentInView] = useInView<HTMLDivElement>()

  if (artifactStatus.loading || versionStatus.loading) {
    return <PageFrame>
      <PageHeading eyebrow="Roadmap" title={artifact?.title ?? 'Roadmap'} actions={<button type="button" onClick={goBack} className={buttonSecondary}>Back</button>} />
      <div className="mt-5 flex items-center gap-3">
        <div className="h-3 flex-1 animate-pulse rounded-full bg-foreground/[0.07]" />
        <div className="h-4 w-20 animate-pulse rounded bg-foreground/[0.06]" />
      </div>
      <div role="status" aria-label="Loading roadmap"><RoadmapPathSkeleton /></div>
    </PageFrame>
  }
  if (artifactStatus.error || versionStatus.error || !roadmap) {
    return <PageFrame>
      <PageHeading title={artifact?.title ?? 'Roadmap'} actions={<button type="button" onClick={goBack} className={buttonSecondary}>Back</button>} />
      <div className="mt-8"><ErrorState message={apiErrorMessage(artifactStatus.error ?? versionStatus.error)} onRetry={versionStatus.retry} /></div>
    </PageFrame>
  }

  const sections = pathSections(roadmap)
  const upNext = upNextSectionId(sections)
  const selected = roadmap.milestones.find((m) => m.id === selectedMilestoneId) ?? null
  const selectedDone = selected ? progressById[selected.id]?.status === 'DONE' : false

  function openLesson(sectionId: string) {
    selectMilestone(sectionId)
    setOpenNode(null)
    setLessonOpen(true)
  }
  function pressNode(sectionId: string, key: string) {
    selectMilestone(sectionId)
    setOpenNode((cur) => (cur === key ? null : key))
  }
  function jumpTo(sectionId: string) {
    selectMilestone(sectionId)
    document.getElementById(`rp-${sectionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return <PageFrame>
    <PageHeading
      eyebrow="Roadmap"
      title={roadmap.preferences.title || artifact?.title || 'Roadmap'}
      subtitle={roadmap.goal.trim().toLowerCase() === (roadmap.preferences.title || artifact?.title || '').trim().toLowerCase() ? undefined : roadmap.goal}
      actions={<span className="flex items-center gap-2">
        <button type="button" onClick={goBack} className={buttonSecondary}>Back</button>
        <ActionMenu label="Roadmap options" items={[{ label: 'Replan roadmap…', icon: 'sparkles', onSelect: () => setReplanOpen(true) }]} />
      </span>}
    />
    <div className="mt-5 flex items-center gap-3">
      <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={completion.percent} aria-label="Roadmap progress" className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-surface">
        <div className="h-full rounded-full bg-[var(--ui-path-done)] transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${completion.percent}%` }} />
      </div>
      <span className="shrink-0 text-sm font-semibold text-muted">{roadmapProgressLabel(completion.done, completion.total)}</span>
    </div>
    {progressError ? <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1">{apiErrorMessage(progressError)}</span>
      <button type="button" onClick={clearProgressError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}

    <nav aria-label="Roadmap steps" className="mx-auto mt-6 max-w-[36rem] pb-24">
      {sections.map((section) => <section key={section.id} id={`rp-${section.id}`} data-state={section.state} aria-labelledby={`rp-title-${section.id}`}
        className="rp-section scroll-mt-4">
        {section.id === upNext ? <UpNextCard section={section} total={sections.length} onJump={() => jumpTo(section.id)} /> : null}
        <header className="rp-banner sticky top-3 z-10 flex items-stretch overflow-hidden rounded-2xl">
          <div className="min-w-0 flex-1 px-4 py-3">
            <p className="text-xs font-bold uppercase tracking-wide opacity-85">{sectionEyebrow(section, sections.length)}{section.state === 'done' ? ' · Done' : ''}</p>
            <h2 id={`rp-title-${section.id}`} className="mt-0.5 break-words text-lg font-bold leading-snug">{section.title}</h2>
          </div>
          <button type="button" onClick={() => openLesson(section.id)} aria-label={`Open the lesson: ${section.title}`}
            className="rp-banner-button rp-banner-divider grid w-14 shrink-0 place-items-center border-l-2 transition-colors motion-reduce:transition-none">
            <AppIcon name="journal" className="size-6" />
          </button>
        </header>
        <ol className={`grid justify-items-center gap-7 pb-10 ${section.state === 'current' ? 'pt-20' : 'pt-10'}`}>
          {section.nodes.map((node, i) => {
            const start = section.state === 'current' && i === 0
            const done = section.state === 'done'
            const open = openNode === node.key
            return <li key={node.key} className={`relative ${open ? 'z-30' : ''}`} style={{ transform: `translateX(calc(${node.shift} * 4.75rem))` }}>
              <div ref={start ? currentRef : undefined} className="relative">
                {start && !open ? <span aria-hidden className="rp-start absolute -top-12 left-1/2 whitespace-nowrap rounded-xl px-3 py-1.5 text-sm font-extrabold uppercase tracking-wide">Start</span> : null}
                {start ? <span aria-hidden className="rp-ring" /> : null}
                <button type="button" aria-expanded={open} aria-label={`${node.label}: ${section.title}${done ? ' (done)' : ''}`} onClick={() => pressNode(section.id, node.key)}
                  className="rp-node">
                  <AppIcon name={done && node.kind === 'finish' ? 'check' : NODE_ICONS[node.kind]} className="relative z-[1] size-8" />
                </button>
              </div>
              {open ? <NodeCard
                section={section} node={node} online={online}
                done={progressById[section.id]?.status === 'DONE'} saving={savingMilestoneId === section.id}
                cardsBusy={lessonValue.busy === 'cards'}
                onClose={() => setOpenNode(null)}
                onLesson={() => openLesson(section.id)}
                onCards={() => { setOpenNode(null); void lessonValue.makeFlashcards() }}
                onFinish={() => { setOpenNode(null); void toggleMilestone(section.id) }}
              /> : null}
            </li>
          })}
        </ol>
      </section>)}
      <div className="grid justify-items-center gap-3 pt-2 text-center">
        <span className={`grid size-20 place-items-center rounded-full ${completion.done === completion.total && completion.total > 0 ? 'bg-[var(--ui-path-done)] text-inverse' : 'bg-surface text-muted'}`}>
          <AppIcon name="checkCircle" className="size-9" />
        </span>
        <p className="text-base font-bold text-foreground">Finish line</p>
        <p className="max-w-[26rem] text-sm text-muted">{roadmap.goal}</p>
      </div>
    </nav>

    {!currentInView && sections.some((s) => s.state === 'current') ? <button type="button" aria-label="Jump to your current step"
      onClick={() => { const current = sections.find((s) => s.state === 'current'); if (current) jumpTo(current.id) }}
      className="gloss-btn gloss-btn--light fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-6 z-20 grid size-12 place-items-center rounded-2xl text-[var(--ui-path-current)]">
      <AppIcon name="arrowUp" className="size-5 rotate-180" />
    </button> : null}

    {/* The lesson slides out at the side like the chat panel: docked from lg (pushes the path), a sheet below. */}
    <SidePanel open={lessonOpen && selected !== null} onClose={() => setLessonOpen(false)}
      title={selected?.title ?? 'Lesson'}
      description={selected ? `${selected.effortHours}h · ${toReadLabel(toReadItems(selected, lessonValue.lesson).length)}` : undefined}
      footer={selected ? <LessonActions value={lessonValue} online={online} done={selectedDone} saving={savingMilestoneId === selected.id} onToggle={() => void toggleMilestone(selected.id)} /> : null}>
      {selected ? <LessonBody value={lessonValue} toRead={toReadItems(selected, lessonValue.lesson)} /> : null}
    </SidePanel>
    <Dialog open={replanOpen} onClose={() => setReplanOpen(false)} title="Replan roadmap" description={`Change your pace or target date. Up to ${ROADMAP_RETAIN_MAX} checked steps keep their progress.`}>
      <ReplanSection value={value} />
    </Dialog>
  </PageFrame>
}

const NODE_ICONS: Record<PathNodeKind, IconName> = { lesson: 'journal', cards: 'card', finish: 'checkCircle' }

/** The card under a pressed button: what it is, and the one thing to do. Esc or a click outside closes it. */
function NodeCard({ section, node, online, done, saving, cardsBusy, onClose, onLesson, onCards, onFinish }: {
  section: PathSection; node: PathNode; online: boolean; done: boolean; saving: boolean; cardsBusy: boolean
  onClose: () => void; onLesson: () => void; onCards: () => void; onFinish: () => void
}) {
  const action = node.kind === 'lesson' ? { label: 'Read lesson', run: onLesson, disabled: false }
    : node.kind === 'cards' ? { label: cardsBusy ? 'Starting…' : 'Make flashcards', run: onCards, disabled: !online || cardsBusy }
    : { label: saving ? 'Saving…' : done ? 'Not done yet' : 'Mark done', run: onFinish, disabled: !online || saving }
  return <>
    <button type="button" tabIndex={-1} aria-hidden onClick={onClose} className="fixed inset-0 z-20 cursor-default" />
    <div role="dialog" aria-label={`${node.label}: ${section.title}`} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
      className="rp-pop absolute left-1/2 top-[calc(100%+1rem)] z-30 w-[min(18rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl p-4 text-left gloss-pop">
      <span aria-hidden className="rp-pop-arrow absolute -top-2 left-1/2 size-4 -translate-x-1/2 rotate-45 rounded-sm" />
      <p className="relative text-base font-bold">{node.label}</p>
      <p className="relative mt-1 text-sm opacity-90">{node.hint}</p>
      <button type="button" autoFocus onClick={action.run} disabled={action.disabled}
        className="rp-pop-action relative mt-4 min-h-11 w-full rounded-xl px-4 text-sm font-extrabold uppercase tracking-wide disabled:opacity-60">
        {action.label}
      </button>
    </div>
  </>
}

function UpNextCard({ section, total, onJump }: { section: PathSection; total: number; onJump: () => void }) {
  return <div className="mb-8 grid justify-items-center gap-2 rounded-2xl border border-default bg-surface px-5 py-6 text-center">
    <span className="rounded-md bg-raised px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-muted">Up next</span>
    <p className="text-lg font-bold text-foreground">{section.title}</p>
    <p className="text-sm text-muted">{sectionEyebrow(section, total)} · {toReadLabel(section.toRead)}</p>
    <button type="button" onClick={onJump} className={`${buttonSecondary} mt-2 w-full max-w-[20rem] uppercase tracking-wide`}>Jump here</button>
  </div>
}

function LessonActions({ value, online, done, saving, onToggle }: { value: RoadmapLessonValue; online: boolean; done: boolean; saving: boolean; onToggle: () => void }) {
  const { lesson, busy, openAsNote, makeFlashcards } = value
  const ready = lessonPhase(lesson) === 'ready'
  return <div className="grid w-full grid-cols-2 gap-2">
    <button type="button" onClick={() => void openAsNote()} disabled={!ready || busy !== null || !online} className={`${buttonSecondary} min-w-0`}>
      <AppIcon name="document" className="size-4" />{busy === 'note' ? 'Opening…' : 'Open as note'}
    </button>
    <button type="button" onClick={() => void makeFlashcards()} disabled={busy !== null || !online} className={`${buttonSecondary} min-w-0`}>
      <AppIcon name="card" className="size-4" />{busy === 'cards' ? 'Starting…' : 'Flashcards'}
    </button>
    <button type="button" onClick={onToggle} disabled={saving || !online} className={`${done ? buttonSecondary : buttonPrimary} col-span-2`}>
      <AppIcon name={done ? 'checkCircle' : 'check'} className="size-4" />{saving ? 'Saving…' : done ? 'Done' : 'Mark done'}
    </button>
  </div>
}

function LessonBody({ value, toRead }: { value: RoadmapLessonValue; toRead: string[] }) {
  const { lesson, status, error, clearError, retry } = value
  const phase = lessonPhase(lesson)
  const ready = phase === 'ready' && lesson !== null
  return <div className="grid gap-6">
    {error ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1">{apiErrorMessage(error)}</span>
      <button type="button" onClick={clearError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    {status.error ? <ErrorState message={apiErrorMessage(status.error)} onRetry={status.retry} />
      : phase === 'failed' ? <ErrorState message="We couldn’t write this lesson." onRetry={() => void retry()} />
      : !ready ? <div role="status" className="rounded-xl border border-default bg-surface px-4 py-6 text-sm text-muted">
        <p className="font-medium text-foreground">Writing this lesson…</p>
        <p className="mt-1">It’s built from your sources. You can close this and come back.</p>
        {toRead.length ? <ul className="mt-4 list-disc space-y-1 pl-5">{toRead.map((t, i) => <li key={i}>{t}</li>)}</ul> : null}
      </div>
      : <>
        {lesson.summary ? <section aria-labelledby="lesson-short">
          <h3 id="lesson-short" className="text-xs font-bold uppercase tracking-wide text-muted">In short</h3>
          <p className="mt-1.5 text-base leading-7 text-foreground"><LiveText text={lesson.summary} /></p>
        </section> : null}
        {lesson.keyPoints.length > 0 ? <section aria-labelledby="lesson-points">
          <h3 id="lesson-points" className="text-xs font-bold uppercase tracking-wide text-muted">Key points</h3>
          <ul className="mt-1.5 list-disc space-y-1.5 pl-5 text-base text-foreground">{lesson.keyPoints.map((p, i) => <li key={i}><LiveText text={p} /></li>)}</ul>
        </section> : null}
        {lesson.topics.length > 0 ? <section aria-labelledby="lesson-topics">
          <h3 id="lesson-topics" className="text-xs font-bold uppercase tracking-wide text-muted">Top 10 topics</h3>
          <ol className="mt-2 grid gap-2">
            {lesson.topics.map((t, i) => <li key={i} className="flex gap-3 rounded-xl bg-surface px-3 py-2.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-raised text-xs font-bold text-muted">{i + 1}</span>
              <span className="min-w-0"><span className="block text-sm font-semibold text-foreground"><LiveText text={t.name} /></span>
                <span className="block text-sm text-muted"><LiveText text={t.detail} /></span></span>
            </li>)}
          </ol>
        </section> : null}
        {lesson.readings.length > 0 ? <section aria-labelledby="lesson-read">
          <h3 id="lesson-read" className="text-xs font-bold uppercase tracking-wide text-muted">To read</h3>
          <ul className="mt-1.5 grid gap-1.5">
            {lesson.readings.map((r, i) => <li key={i} className="flex items-start gap-2 text-sm text-foreground">
              <AppIcon name="document" className="mt-0.5 size-4 shrink-0 text-muted" />
              <span>{r.title}{r.pages ? <span className="text-muted"> · {r.pages}</span> : null}</span>
            </li>)}
          </ul>
        </section> : null}
      </>}
  </div>
}

function ReplanSection({ value }: { value: RoadmapDetailValue }) {
  const {
    online, roadmap, retainedIds, toggleRetainedId, replanHours, setReplanHours, replanDeadline, setReplanDeadline,
    replanState, requestReplan, cancelReplan, confirmReplan, replanError, replanProgress, selectedMilestoneId,
  } = value
  if (!roadmap) return null
  const selected = roadmap.milestones.find((m) => m.id === selectedMilestoneId) ?? null
  return <div>
    {roadmap.timeline ? <p className="text-sm text-muted">
      Schedule: {roadmap.timeline.startDate} → {roadmap.timeline.endDate} · {roadmap.timeline.totalHours}h total ({roadmap.preferences.hoursPerWeek}h/wk)
    </p> : null}
    <ul className="mt-3 grid gap-1 sm:grid-cols-2">
      {roadmap.milestones.map((m) => <li key={m.id}><label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-foreground">
        <input type="checkbox" checked={retainedIds.includes(m.id)} onChange={() => toggleRetainedId(m.id)} className="size-4 accent-button" />
        <span className="min-w-0 truncate">Keep: {m.title}{m.id === selected?.id ? ' (open)' : ''}</span>
      </label></li>)}
    </ul>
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
      body={`Creates a new roadmap version while preserving ${retainedIds.length} retained ${retainedIds.length === 1 ? 'step' : 'steps'} and their progress.`}
      confirmLabel="Replan roadmap"
    />
  </div>
}
