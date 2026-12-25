'use client'

import { useState } from 'react'
import { AppIcon } from '../AppIcon'
import { useNavigation } from '@/hooks/use-navigation'
import { useDeckGenerate, useDeckReview, type DeckGenerateValue, type DeckReviewValue } from '@/hooks/use-flashcards'
import type { DueCard } from '../../../lib/api/flashcards'
import { ApiError, apiErrorMessage } from '../../../lib/api/errors'
import {
  CARD_TYPES,
  FLASHCARD_ITEM_COUNT_MAX,
  FLASHCARD_ITEM_COUNT_MIN,
  REVIEW_GRADES,
  cardTagLabel,
  cardTypeLabel,
  dueQueueCopy,
  formatClozePlainText,
  splitCloze,
  type DeckScopeKind,
} from './flashcardModel'
import { readText } from './quizModel'
import { ActionMenu, ConfirmDialog, Dialog, EmptyState, ErrorState, ListSkeleton, PageFrame, PageHeading, buttonPrimary, buttonQuiet, buttonSecondary, iconButton, inputClass, labelClass } from './ui'
import { LiveText } from './LiveText'
import { StudySources } from './StudySources'
import { Select } from '@/components/product/workspace/Select'

/** The deck screen: the new-deck form at `?deck=new`, otherwise the review queue. */
export function DeckView({ deckId }: { deckId: string }) {
  if (deckId === 'new') return <DeckGenerateScreen />
  return <DeckReviewScreen key={deckId} deckId={deckId} />
}

function OfflineNotice({ copy }: { copy: string }) {
  return <div role="status" className="mt-6 flex items-center gap-2 rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">
    <AppIcon name="alert" className="size-4 shrink-0" />{copy}
  </div>
}

const SCOPE_KINDS: { kind: DeckScopeKind; label: string; help: string }[] = [
  { kind: 'NOTE', label: 'One note', help: 'Cards from a single note.' },
  { kind: 'SPACE', label: 'A Space', help: 'Cards from a Space’s notes and sources.' },
  { kind: 'SELECTED_SOURCES', label: 'Sources', help: 'Cards from sources you pick.' },
  { kind: 'LIBRARY', label: 'Everything', help: 'Cards from all your notes and sources.' },
]

function DeckGenerateScreen() {
  const value = useDeckGenerate()
  const { navigate } = useNavigation()
  const { online, readyDeckId, generation, generationProgress } = value
  if (readyDeckId) return <PageFrame>
    <PageHeading title="Deck ready" subtitle="Your cards are written and due for review." />
    <div className="mt-8"><EmptyState icon="checkCircle" title="Your deck is ready"
      body="Start with the first due card. Reviews schedule each card’s next appearance."
      action={<button type="button" onClick={() => navigate(`deck:${readyDeckId}`)} className={buttonPrimary}>Start reviewing</button>} /></div>
  </PageFrame>
  if (generation) return <GenerationProgressScreen value={value} />
  return <PageFrame>
    <PageHeading title="New deck" subtitle="Pick what the cards cover, tune the options, and we’ll write the deck." />
    {!online ? <OfflineNotice copy="You’re offline. Reconnect to make a deck." /> : null}
    <GenerateForm value={value} />
    {generationProgress ? <p role="status" className="mt-6 text-sm text-muted">{generationProgress}</p> : null}
  </PageFrame>
}

function GenerationProgressScreen({ value }: { value: DeckGenerateValue }) {
  const { online, generation, generationStatus, generationProgress, generationFailure, generating, retryGenerate, backToForm } = value
  const canceled = generation?.state === 'CANCELED'
  return <PageFrame>
    <PageHeading title="Making your deck" subtitle="Cards are written in batches. This page follows along on its own."
      actions={<button type="button" onClick={backToForm} className={buttonSecondary}>Back to options</button>} />
    {!online ? <OfflineNotice copy="You’re offline. The deck keeps generating; progress resumes when you reconnect." /> : null}
    <div className="mt-8">
      {generationStatus.loading ? <ListSkeleton rows={2} label="Reading generation progress" />
        : generationStatus.error ? <ErrorState message={apiErrorMessage(generationStatus.error)} onRetry={generationStatus.retry} />
        : canceled ? <div role="status" className="flex flex-col items-center rounded-[1.15rem] border border-default px-6 py-10 text-center">
          <AppIcon name="stop" className="size-6 text-muted" />
          <p className="mt-3 text-base font-medium text-foreground">Generation canceled</p>
          <p className="mt-1.5 max-w-[24rem] text-sm leading-6 text-muted">Nothing was published. Try again with the same options, or change what it covers.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => void retryGenerate()} disabled={generating || !online} className={buttonPrimary}>{generating ? 'Trying again…' : 'Try again'}</button>
            <button type="button" onClick={backToForm} className={buttonSecondary}>Change what it covers</button>
          </div>
        </div>
        : generationFailure ? <ErrorState message={apiErrorMessage(generationFailure)} />
        : <div role="status" className="flex items-center gap-3 rounded-[1.15rem] border border-default bg-raised p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface text-muted"><AppIcon name="card" className="size-5" /></span>
          <span className="min-w-0">
            <span className="block text-base font-medium text-foreground">{generationProgress ?? 'Starting…'}</span>
            <span className="mt-0.5 block text-sm text-muted">Safe to leave — the deck keeps generating{generation?.reused ? ' (matched your existing deck, no charge)' : ''}.</span>
          </span>
        </div>}
      {generationFailure && !canceled ? <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" onClick={() => void retryGenerate()} disabled={generating || !online} className={buttonPrimary}>{generating ? 'Trying again…' : 'Try again'}</button>
        <button type="button" onClick={backToForm} className={buttonSecondary}>Change what it covers</button>
      </div> : null}
    </div>
  </PageFrame>
}

function GenerateForm({ value }: { value: DeckGenerateValue }) {
  const {
    online, scopeKind, setScopeKind, scope, setNoteId, setSpaceId, toggleSourceId,
    preferences, setPreferences, toggleCardType, noteOptions, spaceOptions, sourceOptions,
    optionsStatus, scopeError, generate, generating, generateError, clearGenerateError,
  } = value
  const disabled = generating || !online || optionsStatus.loading
  return <div className="mt-8 grid gap-8">
    {generateError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(generateError)}</span>
      <button type="button" onClick={clearGenerateError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    {optionsStatus.loading ? <ListSkeleton rows={3} label="Loading your notes and sources" />
      : optionsStatus.error ? <ErrorState message={apiErrorMessage(optionsStatus.error)} onRetry={optionsStatus.retry} />
      : <fieldset disabled={disabled}>
        <legend className="text-sm font-semibold text-foreground">What should the cards cover?</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {SCOPE_KINDS.map((option) => <label key={option.kind} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-default bg-raised px-3.5 py-2.5 transition-colors has-checked:border-button">
            <input type="radio" name="deck-scope" checked={scopeKind === option.kind} onChange={() => setScopeKind(option.kind)} className="mt-1 size-5 shrink-0 accent-button" />
            <span className="min-w-0"><span className="block text-base text-foreground">{option.label}</span><span className="block text-sm text-muted">{option.help}</span></span>
          </label>)}
        </div>
        <div className="mt-4">
          {scope.kind === 'NOTE' ? (noteOptions.length ? <><label htmlFor="deck-note" className={labelClass}>Note</label>
            <Select id="deck-note" value={scope.noteId} onChange={(event) => setNoteId(event.target.value)} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
              <option value="">Choose a note…</option>
              {noteOptions.map((note) => <option key={note.id} value={note.id}>{note.title}</option>)}
            </Select></> : <EmptyState icon="document" title="No notes yet" body="Write a note first, then make cards from it." />)
            : scope.kind === 'SPACE' ? (spaceOptions.length ? <><label htmlFor="deck-space" className={labelClass}>Space</label>
              <Select id="deck-space" value={scope.spaceId} onChange={(event) => setSpaceId(event.target.value)} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
                <option value="">Choose a Space…</option>
                {spaceOptions.map((space) => <option key={space.id} value={space.id}>{space.name}</option>)}
              </Select></> : <EmptyState icon="space" title="No active Spaces" body="Make a Space first, or cover everything instead." />)
            : scope.kind === 'SELECTED_SOURCES' ? (sourceOptions.length ? <fieldset>
              <legend className={labelClass}>Sources ({scope.sourceIds.length} picked)</legend>
              <ul className="mt-2 grid gap-1">
                {sourceOptions.map((source) => <li key={source.id}><label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface">
                  <input type="checkbox" checked={scope.sourceIds.includes(source.id)} onChange={() => toggleSourceId(source.id)} className="size-5 shrink-0 accent-button" />
                  <span className="min-w-0 truncate text-base text-foreground">{source.title}</span>
                </label></li>)}
              </ul>
            </fieldset> : <EmptyState icon="library" title="No ready sources" body="Add a source to your Library first, or cover everything instead." />)
            : <p className="rounded-xl border border-default bg-surface px-4 py-3 text-sm text-muted">Covers all your notes and sources. You chose this explicitly — nothing wider is searched.</p>}
        </div>
      </fieldset>}
    <fieldset disabled={disabled} className="grid gap-4">
      <legend className="text-sm font-semibold text-foreground">Options</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="deck-title" className={labelClass}>Title (optional)</label>
          <input id="deck-title" type="text" value={preferences.title} onChange={(event) => setPreferences({ title: event.target.value })} placeholder="e.g. Networking basics" className={inputClass} /></div>
        <div><label htmlFor="deck-topic" className={labelClass}>Topic focus (optional)</label>
          <input id="deck-topic" type="text" value={preferences.topic} onChange={(event) => setPreferences({ topic: event.target.value })} placeholder="e.g. network protocols" className={inputClass} /></div>
        <div><label htmlFor="deck-difficulty" className={labelClass}>Difficulty</label>
          <Select id="deck-difficulty" value={preferences.difficulty} onChange={(event) => setPreferences({ difficulty: event.target.value as DeckGenerateValue['preferences']['difficulty'] })} className="min-h-11 w-full rounded-xl border border-default bg-surface px-3 text-base text-foreground">
            <option value="MIXED">Mixed</option><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option>
          </Select></div>
        <div><label htmlFor="deck-count" className={labelClass}>Cards ({FLASHCARD_ITEM_COUNT_MIN}–{FLASHCARD_ITEM_COUNT_MAX})</label>
          <input id="deck-count" type="number" min={FLASHCARD_ITEM_COUNT_MIN} max={FLASHCARD_ITEM_COUNT_MAX} value={preferences.itemCount}
            onChange={(event) => setPreferences({ itemCount: Number(event.target.value) })} className={inputClass} /></div>
      </div>
      <fieldset>
        <legend className={labelClass}>Card types</legend>
        <div className="mt-2 grid gap-1">
          {CARD_TYPES.map((option) => <label key={option.type} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface">
            <input type="checkbox" checked={preferences.cardTypes.includes(option.type)} onChange={() => toggleCardType(option.type)} className="mt-1 size-5 shrink-0 accent-button" />
            <span className="min-w-0"><span className="block text-base text-foreground">{option.label}</span><span className="block text-sm text-muted">{option.help}</span></span>
          </label>)}
        </div>
      </fieldset>
    </fieldset>
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-default pt-6">
      <p className="text-sm text-muted">{scopeError ?? 'Ready when you are.'}{online ? '' : ' Reconnect to generate.'}</p>
      <button type="button" onClick={() => void generate()} disabled={disabled || scopeError !== null} className={buttonPrimary}
        title={scopeError ?? (!online ? 'Reconnect to generate' : undefined)}>
        <AppIcon name="sparkles" className="size-4" />{generating ? 'Starting…' : 'Generate deck'}
      </button>
    </div>
  </div>
}

function DeckReviewScreen({ deckId }: { deckId: string }) {
  const { navigate } = useNavigation()
  const value = useDeckReview(deckId)
  const { online, items, dueStatus, card, deckMaking, deckMakingStalled, recheckDeck, deckFailed, deckFailureCode, deleteDeck, deletingDeck, leave } = value
  if (deckFailed) {
    const reason = deckFailureCode ? apiErrorMessage(new ApiError(500, deckFailureCode, null, null)) : 'We couldn’t finish building this flashcard deck.'
    return <PageFrame>
      <PageHeading title="Deck failed" subtitle="This deck couldn’t be created."
        actions={<button type="button" onClick={leave} className={buttonSecondary}>Back to Space</button>} />
      <div role="alert" className="mt-8">
        <EmptyState
          icon="alert"
          title="Flashcard generation failed"
          body={reason}
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <button type="button" onClick={() => navigate('deck:new')} className={buttonPrimary}>Create a new deck</button>
              <button type="button" onClick={() => void deleteDeck()} disabled={deletingDeck || !online} className={buttonSecondary}>
                {deletingDeck ? 'Deleting…' : 'Delete deck'}
              </button>
            </div>
          }
        />
      </div>
    </PageFrame>
  }
  if (deckMaking) return <PageFrame>
    <PageHeading title="Review deck" subtitle="Making your cards…"
      actions={<button type="button" onClick={leave} className={buttonSecondary}>Back to Space</button>} />
    <div role="status" className="mt-8">
      <EmptyState
        icon="sparkles"
        title={deckMakingStalled ? 'Still building your deck…' : 'Making your cards…'}
        body={deckMakingStalled
          ? 'This is taking longer than usual. You can check again or come back later.'
          : 'The cards are being written from your material. This page opens them as soon as they are ready.'}
        action={deckMakingStalled
          ? <button type="button" onClick={recheckDeck} className={buttonSecondary}>Check again</button>
          : undefined}
      />
    </div>
  </PageFrame>
  return <div className="mx-auto flex w-full max-w-2xl flex-col px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-6">
    <ReviewTopBar value={value} />
    {!online ? <OfflineNotice copy="You’re offline. Reconnect to load due cards and send reviews." /> : null}
    <div className="mt-6 sm:mt-10">
      {dueStatus.loading ? <ListSkeleton rows={3} label="Loading due cards" />
        : dueStatus.error ? <ErrorState message={apiErrorMessage(dueStatus.error)} onRetry={dueStatus.retry} />
        : items.length === 0 || !card ? <CaughtUp value={value} />
        : <ReviewQueue key={deckId} value={value} />}
    </div>
  </div>
}

/** ✕ to leave, a thin progress bar, the "3 of 20" count and the queue button. */
function ReviewTopBar({ value }: { value: DeckReviewValue }) {
  const { progress, leave, items, dueStatus, card } = value
  const [queueOpen, setQueueOpen] = useState(false)
  return <header className="flex items-center gap-2 sm:gap-3">
    <button type="button" onClick={leave} className={iconButton} aria-label="Leave review"><AppIcon name="close" className="size-5" /></button>
    <div role="progressbar" aria-label="Review progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface">
      <div className="fc-bar h-full rounded-full bg-path-done" style={{ width: `${progress.percent}%` }} />
    </div>
    <p className="shrink-0 text-sm font-semibold tabular-nums text-muted">{progress.label}</p>
    {items.length > 0 && !dueStatus.loading ? <button type="button" onClick={() => setQueueOpen(true)} className={buttonQuiet} aria-label="Open queue">
      <AppIcon name="menu" className="size-4" /><span className="hidden sm:inline">Queue</span>
    </button> : null}
    <Dialog open={queueOpen} onClose={() => setQueueOpen(false)} variant="drawer" title="Queue"
      description={dueQueueCopy(Math.max(0, items.length - value.reviewedCount), value.reviewedCount, dueStatus.hasMore ?? false)}>
      <DueList value={value} onPick={() => setQueueOpen(false)} current={card?.id ?? null} />
    </Dialog>
  </header>
}

function CaughtUp({ value }: { value: DeckReviewValue }) {
  const { reviewedCount, dueStatus, leave, items } = value
  const none = items.length === 0
  return <div role="status" className="flex flex-col items-center px-2 py-10 text-center sm:py-16">
    <span className="grid size-20 place-items-center rounded-full bg-path-done text-inverse"><AppIcon name="check" className="size-10" /></span>
    <h1 className="mt-6 font-display text-3xl text-foreground">{none ? 'No cards due' : 'All caught up'}</h1>
    <p className="mt-2 max-w-[24rem] text-base text-muted">
      {none ? 'Nothing needs review right now. New cards become due on their schedule.'
        : `${reviewedCount} ${reviewedCount === 1 ? 'card' : 'cards'} reviewed.${dueStatus.hasMore ? ' More are still loading in.' : ''}`}
    </p>
    <div className="mt-8 flex flex-wrap justify-center gap-3">
      <button type="button" onClick={leave} className={buttonPrimary}>Back to Space</button>
      {dueStatus.hasMore ? <button type="button" onClick={dueStatus.loadMore} disabled={dueStatus.loadingMore} className={buttonSecondary}>{dueStatus.loadingMore ? 'Loading…' : 'Load more cards'}</button>
        : <button type="button" onClick={dueStatus.retry} className={buttonSecondary}>Check again</button>}
    </div>
  </div>
}

function ReviewQueue({ value }: { value: DeckReviewValue }) {
  const { card } = value
  if (!card) return null
  return <CurrentCard value={value} card={card} />
}

/** One front as text, with each `[[c1]]` cloze marker drawn as a blank gap or revealed inline answer. */
function FrontText({ front, cloze, clozeAnswers }: { front: string; cloze: boolean; clozeAnswers?: Record<string, string> }) {
  if (!cloze) return <LiveText text={front} />
  return <>{splitCloze(front).map((run, index) => {
    if (run.kind === 'text') return <span key={index}><LiveText text={run.text} /></span>
    const filled = clozeAnswers?.[run.id]
    if (filled) {
      return <span key={index} className="mx-1 inline-block rounded-md bg-feature-research px-2 py-0.5 font-semibold text-accent">{filled}</span>
    }
    return <span key={index} role="img" aria-label={`blank ${run.id}`} className="mx-1 inline-block min-w-16 rounded-md border-b-2 border-strong bg-surface px-2 text-center text-subtle">⋯</span>
  })}</>
}

const FACE = 'fc-face flex min-h-64 w-full flex-col rounded-[1.4rem] border border-default bg-raised p-5 shadow-sm sm:min-h-72 sm:p-7'

function CurrentCard({ value, card }: { value: DeckReviewValue; card: DueCard }) {
  const {
    online, revealed, revealStatus, reveal, flipped, leaving, grade, grading, gradeError, clearGradeError, gradeStale,
    regenState, requestRegen, cancelRegen, confirmRegen, regenError, regenProgress,
  } = value
  const hint = readText(card.hint as unknown)
  const tag = cardTagLabel(card.tags)
  const cloze = card.type === 'CLOZE'
  const replacing = regenState === 'working' || Boolean(regenProgress)
  return <article aria-label="Flashcard" className="grid gap-6">
    <div className="relative pb-5">
      <div aria-hidden className="absolute inset-x-8 bottom-0 top-8 rounded-[1.4rem] border border-default bg-surface opacity-50" />
      <div aria-hidden className="absolute inset-x-4 bottom-2.5 top-4 rounded-[1.4rem] border border-default bg-surface opacity-80" />
      <div key={card.id} data-leaving={leaving} className="fc-slot relative z-10">
        <div className="absolute right-2 top-2 z-20">
          <ActionMenu label="Card actions" items={[{ label: 'Replace this card', icon: 'sparkles', onSelect: requestRegen, disabled: replacing || !online, hint: !online ? 'Offline' : undefined }]} />
        </div>
        {replacing ? (
          <div
            role="status"
            aria-label="Replacing card"
            className="absolute inset-0 z-30 flex items-center justify-center rounded-[1.4rem] bg-raised/45"
          >
            <span
              aria-hidden="true"
              className="size-8 animate-spin rounded-full border-[2.5px] border-default border-t-[#2B62D9] motion-reduce:animate-none"
            />
          </div>
        ) : null}
        <div className={`fc-flip transition-[filter,opacity] duration-200 ${replacing ? 'blur-[6px] opacity-65' : ''}`}>
          <div className="fc-inner" data-flipped={flipped}>
            <button type="button" onClick={reveal} disabled={!online || revealStatus.loading} inert={flipped} aria-label={flipped ? undefined : 'Question. Show answer'} className={`${FACE} fc-front cursor-pointer text-left`}>
              <span className="pr-12 text-xs font-semibold uppercase tracking-[0.12em] text-muted">Question{tag ? ` · ${tag}` : ''}</span>
              <span className="grid flex-1 place-items-center py-6 text-center">
                <span className="block">
                  <span className="block font-display text-2xl leading-snug text-foreground sm:text-3xl"><FrontText front={card.front} cloze={cloze} /></span>
                  {hint ? <span className="mt-3 block text-sm text-muted">Hint: {hint}</span> : null}
                </span>
              </span>
              <span className="block text-center text-xs text-subtle">{revealStatus.loading ? 'Loading answer…' : 'Tap or press Space to flip'}</span>
            </button>
            <div inert={!flipped} aria-hidden={!flipped} className={`${FACE} fc-back`}>
              <span className="pr-12 text-xs font-semibold uppercase tracking-[0.12em] text-muted">Answer</span>
              <div className="grid flex-1 place-items-center py-6 text-center">
                {revealed ? <div>
                  {cloze ? <p className="font-display text-xl leading-snug text-foreground sm:text-2xl"><FrontText front={card.front} cloze clozeAnswers={revealed.clozeAnswers} /></p> : null}
                  {revealed.back ? <p className={`${cloze ? 'mt-3 text-base text-muted' : 'font-display text-2xl leading-snug text-foreground sm:text-3xl'}`}><LiveText text={revealed.back} /></p> : null}
                </div> : null}
              </div>
              {revealed && revealed.citations.length > 0 ? <div className="mx-auto w-full max-w-md"><StudySources citations={revealed.citations} /></div> : null}
            </div>
          </div>
        </div>
      </div>
    </div>
    {!flipped ? <div className="flex flex-col items-center gap-3">
      {revealStatus.error ? <ErrorState message={apiErrorMessage(revealStatus.error)} onRetry={revealStatus.retry} /> : null}
      <button type="button" onClick={reveal} disabled={!online || revealStatus.loading} className={`${buttonPrimary} w-full sm:w-auto sm:min-w-56`} title={!online ? 'Reconnect to reveal the answer' : undefined}>
        {revealStatus.loading ? 'Loading answer…' : 'Show answer'}
      </button>
    </div> : <div>
      <div role="group" aria-label="How well did you recall it?" className="grid grid-cols-4 gap-2 sm:gap-3">
        {REVIEW_GRADES.map((option, index) => <button key={option.rating} type="button" onClick={() => void grade(option.rating)}
          disabled={grading !== null || !online} title={`${option.hint} (key ${index + 1})`}
          className="gloss-btn gloss-btn--light flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-2 text-center disabled:cursor-not-allowed disabled:opacity-60">
          <span className="text-sm font-semibold text-foreground">{grading === option.rating ? 'Saving…' : option.label}</span>
          <span aria-hidden className="text-xs text-muted">{index + 1}</span>
        </button>)}
      </div>
      {!online ? <p role="status" className="mt-2 text-center text-sm text-muted">Reconnect to send your review.</p> : null}
    </div>}
    {gradeError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(gradeError)}{gradeStale ? ' Grade the current card again — nothing was sent twice.' : ''}</span>
      <button type="button" onClick={clearGradeError} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Dismiss</button>
    </div> : null}
    {regenError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-3 text-sm text-danger">
      <span className="min-w-0 flex-1 basis-48">{apiErrorMessage(regenError)}</span>
      <button type="button" onClick={requestRegen} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-raised">Try again</button>
    </div> : null}
    <ConfirmDialog open={regenState === 'confirming'} onClose={cancelRegen} onConfirm={() => void confirmRegen()}
      title="Replace this card?" body="A fresh card takes its place and starts due. Every other card keeps its text and schedule." confirmLabel={regenState === 'working' ? 'Replacing…' : 'Replace card'} />
  </article>
}

function DueList({ value, onPick, current }: { value: DeckReviewValue; onPick: () => void; current: string | null }) {
  const { items, dueStatus, reviewed, jumpTo } = value
  return <section aria-label="Due queue">
    <ul className="divide-y divide-default border-y border-default">
      {items.map((entry) => {
        const done = reviewed(entry.id)
        const now = current === entry.id
        return <li key={entry.id}>
          <button type="button" onClick={() => { jumpTo(entry.id); onPick() }} disabled={done} aria-current={now ? 'true' : undefined}
            className="flex min-h-11 w-full min-w-0 items-center gap-3 py-2.5 text-left disabled:cursor-default">
            <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${now ? 'bg-button text-inverse' : 'bg-surface text-muted'}`}>
              <AppIcon name={done ? 'checkCircle' : 'card'} className="size-4" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">{entry.type === 'CLOZE' ? formatClozePlainText(entry.front) : entry.front}</span>
            <span className="shrink-0 text-xs text-muted">{done ? 'Reviewed' : now ? 'Now' : cardTypeLabel(entry)}</span>
          </button>
        </li>
      })}
    </ul>
    {dueStatus.hasMore ? <div className="mt-4 flex justify-center">
      <button type="button" onClick={dueStatus.loadMore} disabled={dueStatus.loadingMore} className={buttonSecondary}>{dueStatus.loadingMore ? 'Loading…' : 'Load more cards'}</button>
    </div> : null}
  </section>
}
