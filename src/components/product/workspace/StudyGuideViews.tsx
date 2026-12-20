'use client'

import { AppIcon } from '../AppIcon'
import { useNavigation } from '@/hooks/use-navigation'
import {
  useStudyGuideDetail,
  useStudyGuideGenerate,
  type StudyGuideGenerateValue,
} from '@/hooks/use-study-guides'
import { apiErrorMessage } from '@/lib/api/errors'
import type { GuideDetail, GuideDifficulty, GuideTemplate } from '@/lib/api/studyGuides'
import type { ArtifactScopeKind } from './artifactModel'
import {
  GUIDE_BLOCK_KINDS,
  GUIDE_DETAILS,
  GUIDE_DIFFICULTIES,
  GUIDE_SECTION_REGEN_MAX,
  GUIDE_TEMPLATES,
  allowedTopicDepths,
  guideBlockLabel,
  outlineEstimateCopy,
} from './studyGuideModel'
import { citationCopy } from './quizModel'
import { ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageFrame, PageHeading, buttonPrimary, buttonQuiet, buttonSecondary, inputClass, labelClass } from './ui'
import { Select } from '@/components/product/workspace/Select'

export function StudyGuideView({ guideId }: { guideId: string }) {
  if (guideId === 'new') return <StudyGuideGenerateScreen />
  return <StudyGuideDetailScreen key={guideId} guideId={guideId} />
}

const SCOPE_KINDS: { kind: ArtifactScopeKind; label: string; help: string }[] = [
  { kind: 'NOTE', label: 'One note', help: 'Guide from a single note.' },
  { kind: 'SPACE', label: 'A Space', help: 'Guide from a Space’s notes and sources.' },
  { kind: 'SELECTED_SOURCES', label: 'Sources', help: 'Guide from sources you pick.' },
  { kind: 'LIBRARY', label: 'Everything', help: 'Guide from all your notes and sources.' },
]

function StudyGuideGenerateScreen() {
  const value = useStudyGuideGenerate()
  const { navigate } = useNavigation()
  const { online, readyGuideId, generation, generationOutcome } = value

  if (readyGuideId) {
    return <PageFrame>
      <PageHeading title="Study guide ready" subtitle="Your study guide is assembled and ready to read." />
      <div className="mt-8">
        <EmptyState icon="checkCircle" title="Your study guide is ready"
          body="Read every cited section, or replace individual sections later."
          action={<button type="button" onClick={() => navigate(`guide:${readyGuideId}`)} className={buttonPrimary}>Open study guide</button>} />
      </div>
    </PageFrame>
  }

  if (generation && generationOutcome === 'awaiting_outline') {
    return <OutlineApprovalScreen value={value} />
  }

  if (generation) {
    return <GuideProgressScreen value={value} />
  }

  return <PageFrame>
    <PageHeading title="New study guide" subtitle="Choose what to cover, pick a template and depth, and we’ll build a cited guide."
      actions={<button type="button" onClick={() => navigate('artifacts')} className={buttonSecondary}>All artifacts</button>} />
    {!online ? <div role="status" className="mt-6 rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">You’re offline. Reconnect to generate a study guide.</div> : null}
    <GuideGenerateForm value={value} />
  </PageFrame>
}

function OutlineApprovalScreen({ value }: { value: StudyGuideGenerateValue }) {
  const {
    online, preferences, outline, outlineStatus, outlineTopics,
    toggleTopic, moveTopic, setTopicDepth, submitOutline,
    outlineRevisionState, outlineRevisionError, backToForm,
  } = value
  const depths = allowedTopicDepths(preferences.detail)
  const saving = outlineRevisionState === 'saving'
  return <PageFrame>
    <PageHeading title="Review study guide outline" subtitle="Reorder topics, adjust depth, or remove items before generating sections."
      actions={<button type="button" onClick={backToForm} className={buttonSecondary}>Back to options</button>} />
    <div className="mt-8">
      {outlineStatus.loading ? <ListSkeleton rows={4} label="Loading outline" />
        : outlineStatus.error || !outline ? <ErrorState message={apiErrorMessage(outlineStatus.error)} onRetry={outlineStatus.retry} />
        : <div className="grid gap-6">
          <div className="rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">
            {outlineEstimateCopy(outline)} · {outlineTopics.length} of {outline.catalog.length} topics selected
          </div>
          {outline.warnings.length > 0 ? <ul role="status" className="grid gap-1 rounded-xl border border-default bg-raised px-4 py-3 text-sm text-muted">
            {outline.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
          </ul> : null}
          {outlineRevisionError ? <div role="alert" className="rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
            {outlineRevisionState === 'conflict' ? 'Outline changed on the server — we refreshed it. Review and try again.' : apiErrorMessage(outlineRevisionError)}
          </div> : null}
          <section aria-label="Selected outline topics">
            <h2 className="text-sm font-semibold text-foreground">Selected topics ({outlineTopics.length})</h2>
            <ol className="mt-3 grid gap-2">
              {outlineTopics.map((topic, index) => {
                const meta = outline.catalog.find((c) => c.id === topic.id)
                return <li key={topic.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-default bg-raised px-3 py-2.5">
                  <span className="min-w-0 flex-1 basis-44 text-sm font-medium text-foreground">{meta?.title ?? topic.id}</span>
                  <Select
                    aria-label={`Depth for ${meta?.title ?? topic.id}`}
                    value={topic.depth}
                    disabled={saving}
                    onChange={(event) => setTopicDepth(topic.id, event.target.value as GuideDetail)}
                    className="min-h-11 rounded-xl border border-default bg-surface px-3 text-sm text-foreground"
                  >
                    {depths.map((d) => <option key={d} value={d}>{d}</option>)}
                  </Select>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => moveTopic(index, -1)} disabled={saving || index === 0} aria-label="Move up" className="grid min-h-11 min-w-11 place-items-center rounded-lg text-sm text-muted hover:bg-surface disabled:opacity-40">↑</button>
                    <button type="button" onClick={() => moveTopic(index, 1)} disabled={saving || index === outlineTopics.length - 1} aria-label="Move down" className="grid min-h-11 min-w-11 place-items-center rounded-lg text-sm text-muted hover:bg-surface disabled:opacity-40">↓</button>
                    <button type="button" onClick={() => toggleTopic(topic.id, preferences.detail)} disabled={saving || outlineTopics.length <= 1} className={buttonQuiet}>Remove</button>
                  </div>
                </li>
              })}
            </ol>
          </section>
          {outline.catalog.some((c) => !outlineTopics.some((t) => t.id === c.id)) ? <section aria-label="Available catalog topics">
            <h2 className="text-sm font-semibold text-foreground">Other discovered topics</h2>
            <ul className="mt-2 grid gap-2">
              {outline.catalog.filter((c) => !outlineTopics.some((t) => t.id === c.id)).map((topic) => <li key={topic.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-default bg-surface px-3 py-2">
                <span className="min-w-0 flex-1 text-sm text-foreground">{topic.title}</span>
                <button type="button" onClick={() => toggleTopic(topic.id, topic.depth)} disabled={saving} className={buttonSecondary}>Add</button>
              </li>)}
            </ul>
          </section> : null}
          <div className="flex flex-wrap justify-end gap-3 border-t border-default pt-5">
            <button type="button" onClick={() => void submitOutline(false)} disabled={saving || !online || outlineTopics.length === 0} className={buttonSecondary}>
              {saving ? 'Saving…' : 'Save draft'}
            </button>
            <button type="button" onClick={() => void submitOutline(true)} disabled={saving || !online || outlineTopics.length === 0} className={buttonPrimary}>
              <AppIcon name="sparkles" className="size-4" />{saving ? 'Starting…' : 'Approve & generate'}
            </button>
          </div>
        </div>}
    </div>
  </PageFrame>
}

function GuideProgressScreen({ value }: { value: StudyGuideGenerateValue }) {
  const {
    online, generationStatus, generationOutcome, generationProgress, generationFailure,
    generating, resuming, cancelling, retryGenerate, resumeGeneration, cancelGeneration, backToForm,
  } = value
  const { navigate } = useNavigation()
  return <PageFrame>
    <PageHeading title="Building your study guide" subtitle="Sections are researched and written with citations. This page updates on its own."
      actions={<span className="flex flex-wrap gap-2">
        <button type="button" onClick={backToForm} className={buttonSecondary}>Back to options</button>
        <button type="button" onClick={() => navigate('artifacts')} className={buttonQuiet}>All artifacts</button>
      </span>} />
    <div className="mt-8">
      {generationStatus.loading ? <ListSkeleton rows={2} label="Reading generation progress" />
        : generationStatus.error ? <ErrorState message={apiErrorMessage(generationStatus.error)} onRetry={generationStatus.retry} />
        : generationOutcome === 'canceled' ? <EmptyState icon="stop" title="Generation canceled" body="Nothing was published. Try again or adjust your options."
          action={<button type="button" onClick={() => void retryGenerate()} disabled={generating || !online} className={buttonPrimary}>Try again</button>} />
        : generationFailure ? <div className="grid gap-4">
          <ErrorState message={apiErrorMessage(generationFailure)} onRetry={() => void retryGenerate()} />
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void resumeGeneration()} disabled={resuming || !online} className={buttonPrimary}>{resuming ? 'Resuming…' : 'Resume failed sections'}</button>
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

function GuideGenerateForm({ value }: { value: StudyGuideGenerateValue }) {
  const {
    online, scopeKind, setScopeKind, scope, setNoteId, setSpaceId, toggleSourceId,
    preferences, setPreferences, toggleCustomSection, noteOptions, spaceOptions, sourceOptions,
    optionsStatus, scopeError, generate, generating, generateError, clearGenerateError,
  } = value
  const disabled = generating || !online || optionsStatus.loading
  return <div className="mt-8 grid gap-8">
    {generateError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(generateError)}</span>
      <button type="button" onClick={clearGenerateError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    <fieldset disabled={disabled}>
      <legend className="text-sm font-semibold text-foreground">What should the guide cover?</legend>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {SCOPE_KINDS.map((option) => <label key={option.kind} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-default bg-raised px-3.5 py-2.5 has-checked:border-button">
          <input type="radio" name="guide-scope" checked={scopeKind === option.kind} onChange={() => setScopeKind(option.kind)} className="mt-1 size-5 shrink-0 accent-button" />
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
      <legend className="text-sm font-semibold text-foreground">Options</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="guide-title" className={labelClass}>Title (optional)</label>
          <input id="guide-title" type="text" value={preferences.title} onChange={(e) => setPreferences({ title: e.target.value })} placeholder="e.g. Operating Systems Midterm" className={inputClass} /></div>
        <div><label htmlFor="guide-topic" className={labelClass}>Topic focus (optional)</label>
          <input id="guide-topic" type="text" value={preferences.topic} onChange={(e) => setPreferences({ topic: e.target.value })} placeholder="e.g. Virtual memory & paging" className={inputClass} /></div>
        <div className="sm:col-span-2"><label htmlFor="guide-purpose" className={labelClass}>Learning purpose (optional)</label>
          <input id="guide-purpose" type="text" value={preferences.purpose} onChange={(e) => setPreferences({ purpose: e.target.value })} placeholder="e.g. Prepare for Friday’s exam" className={inputClass} /></div>
        <div><label htmlFor="guide-template" className={labelClass}>Template</label>
          <Select id="guide-template" value={preferences.template} onChange={(e) => setPreferences({ template: e.target.value as GuideTemplate })} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
            {GUIDE_TEMPLATES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select></div>
        <div><label htmlFor="guide-detail" className={labelClass}>Depth</label>
          <Select id="guide-detail" value={preferences.detail} onChange={(e) => setPreferences({ detail: e.target.value as GuideDetail })} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
            {GUIDE_DETAILS.map((d) => <option key={d.value} value={d.value}>{d.label} — {d.help}</option>)}
          </Select></div>
        <div><label htmlFor="guide-difficulty" className={labelClass}>Difficulty</label>
          <Select id="guide-difficulty" value={preferences.difficulty} onChange={(e) => setPreferences({ difficulty: e.target.value as GuideDifficulty })} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
            {GUIDE_DIFFICULTIES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </Select></div>
      </div>
      {preferences.template === 'CUSTOM' ? <fieldset>
        <legend className={labelClass}>Custom blocks (Objectives & Explanations always included)</legend>
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          {GUIDE_BLOCK_KINDS.map((kind) => <label key={kind.value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 py-1 hover:bg-surface">
            <input type="checkbox" checked={kind.required || preferences.customSections.includes(kind.value)} disabled={kind.required} onChange={() => toggleCustomSection(kind.value)} className="size-5 shrink-0 accent-button" />
            <span className="text-sm text-foreground">{kind.label}</span>
          </label>)}
        </div>
      </fieldset> : null}
    </fieldset>
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-default pt-6">
      <p className="text-sm text-muted">{scopeError ?? 'Ready when you are.'}</p>
      <button type="button" onClick={() => void generate()} disabled={disabled || scopeError !== null} className={buttonPrimary}>
        <AppIcon name="sparkles" className="size-4" />{generating ? 'Starting…' : 'Generate study guide'}
      </button>
    </div>
  </div>
}

function StudyGuideDetailScreen({ guideId }: { guideId: string }) {
  const value = useStudyGuideDetail(guideId)
  const { online, artifact, artifactStatus, guide, versionStatus, pickedSectionIds, toggleSectionId, regenState, requestRegen, cancelRegen, confirmRegen, regenError, regenProgress, backToArtifacts } = value

  if (artifactStatus.loading || versionStatus.loading) {
    return <PageFrame>
      <PageHeading title="Study guide" actions={<button type="button" onClick={backToArtifacts} className={buttonSecondary}>All artifacts</button>} />
      <div className="mt-8"><ListSkeleton rows={4} label="Loading study guide" /></div>
    </PageFrame>
  }
  if (artifactStatus.error || versionStatus.error || !guide) {
    return <PageFrame>
      <PageHeading title={artifact?.title ?? 'Study guide'} actions={<button type="button" onClick={backToArtifacts} className={buttonSecondary}>All artifacts</button>} />
      <div className="mt-8"><ErrorState message={apiErrorMessage(artifactStatus.error ?? versionStatus.error)} onRetry={versionStatus.retry} /></div>
    </PageFrame>
  }

  return <PageFrame>
    <PageHeading title={guide.title} subtitle={`${guide.sections.length} sections`}
      actions={<button type="button" onClick={backToArtifacts} className={buttonSecondary}>All artifacts</button>} />
    {guide.overview.length > 0 ? <section aria-label="Overview" className="mt-6 rounded-[1.15rem] border border-default bg-raised p-5">
      <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Overview</h2>
      <ul className="mt-2 grid gap-2 text-sm leading-6 text-foreground">
        {guide.overview.map((claim, index) => <li key={index}>{claim.text}</li>)}
      </ul>
    </section> : null}
    {regenProgress ? <p role="status" className="mt-4 rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">{regenProgress}</p> : null}
    {regenError ? <div role="alert" className="mt-4 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">{apiErrorMessage(regenError)}</div> : null}
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted">Select up to {GUIDE_SECTION_REGEN_MAX} sections to rewrite while keeping everything else.</p>
      <button type="button" onClick={requestRegen} disabled={!online || pickedSectionIds.length === 0 || regenState === 'working'} className={buttonSecondary}>
        <AppIcon name="sparkles" className="size-4" />Regenerate selected ({pickedSectionIds.length})
      </button>
    </div>
    <ol className="mt-6 grid gap-6">
      {guide.sections.map((section) => <li key={section.id} className="rounded-[1.15rem] border border-default bg-raised p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" checked={pickedSectionIds.includes(section.id)} onChange={() => toggleSectionId(section.id)} className="size-5 shrink-0 accent-button" />
            <span className="text-base font-semibold text-foreground">{section.title}</span>
          </label>
          <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium text-muted">{section.depth}</span>
        </div>
        <div className="mt-4 grid gap-4">
          {section.blocks.map((block, blockIndex) => <div key={blockIndex} className="rounded-xl bg-surface p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">{guideBlockLabel(block.kind)}</p>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-foreground">{block.text}</p>
            {block.evidence.length > 0 ? <ul className="mt-2 flex flex-wrap gap-2">
              {block.evidence.map((evId) => {
                const citation = guide.citations[evId]
                return citation ? <li key={evId} className="rounded-md bg-raised px-2 py-0.5 text-xs text-muted">{citationCopy(citation)}</li> : null
              })}
            </ul> : null}
          </div>)}
        </div>
      </li>)}
    </ol>
    <ConfirmDialog
      open={regenState === 'confirming'}
      onClose={cancelRegen}
      onConfirm={() => void confirmRegen()}
      title={`Regenerate ${pickedSectionIds.length} ${pickedSectionIds.length === 1 ? 'section' : 'sections'}?`}
      body="Selected sections are rewritten into a new immutable version while unselected sections remain unchanged."
      confirmLabel="Regenerate sections"
    />
  </PageFrame>
}
