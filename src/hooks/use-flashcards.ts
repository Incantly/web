'use client'

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createFeatureContext, useFeatureContext } from '@/components/product/features/createFeatureContext'
import { artifactSpaceId } from '@/components/product/assistant/studyCardModel'
import { useCurrentUser } from '@/components/product/SessionGate'
import type { ListStatus } from '@/components/product/workspace/views'
import { useLibrary } from '@/hooks/use-library'
import { artifactKey } from '@/hooks/use-artifacts'
import { useNavigation } from '@/hooks/use-navigation'
import { useNotes } from '@/hooks/use-notes'
import { useOnlineStatus } from '@/hooks/use-sharing'
import { useSpaces } from '@/hooks/use-spaces'
import {
  DEFAULT_DECK_PREFERENCES,
  FLASHCARD_DUE_LIMIT,
  FLASHCARD_GENERATION_POLL_MS,
  buildDeckPreferences,
  buildDeckScope,
  clampElapsedMs,
  currentCard,
  dueNextCursor,
  generationFailureCode,
  generationOutcome,
  generationProgressCopy,
  isCurrentReveal,
  reviewInput,
  reviewKeyAction,
  reviewProgress,
  scopeSelectionError,
  type DeckPreferencesForm,
  type DeckScopeKind,
  type DeckScopeSelection,
} from '@/components/product/workspace/flashcardModel'
import { isUsableSource, type SourceRecord } from '@/components/product/workspace/model'
import { ApiError, isApiError } from '@/lib/api/errors'
import {
  flashcardsApi,
  type CardType,
  type DeckGeneration,
  type DeckPreferencesInput,
  type DeckScope,
  type DueCard,
  type DueCards,
  type RevealedCard,
  type ReviewRating,
} from '@/lib/api/flashcards'
import { artifactsApi, type Artifact } from '@/lib/api/artifacts'
import { retryDeckRequest } from '@/components/product/workspace/studyModel'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import { confirmActionMachine, useMachine } from '@/lib/state-machine'

export const flashcardsDueKey = (userId: string, deckId: string) => ['flashcards-due', userId, deckId] as const
export const flashcardRevealKey = (userId: string, deckId: string, versionId: string, cardId: string) => ['flashcard-reveal', userId, deckId, versionId, cardId] as const
export const flashcardGenerationKey = (userId: string, jobId: string) => ['flashcard-generation', userId, jobId] as const

/** A new deck's request as posted, so "Try again" can resend it from any screen that started it. */
export type DeckRequest = { scope: DeckScope; preferences: DeckPreferencesInput }

/** A deck generation or card replacement being followed, so leaving the screen does not lose it. Memory only. */
export type PendingGeneration = { jobId: string; deckId: string; mode: 'CREATE' | 'REGENERATE'; request?: DeckRequest }

export type FlashcardsValue = {
  online: boolean
  pending: PendingGeneration | null
  trackGeneration: (pending: PendingGeneration) => void
  clearGeneration: () => void
}

export const FlashcardsContext = createFeatureContext<FlashcardsValue>('Flashcards')

/** Connection state plus the generation being followed. Runs once, in `FlashcardsProvider`. */
export function useFlashcardsState(): FlashcardsValue {
  const online = useOnlineStatus()
  const [pending, setPending] = useState<PendingGeneration | null>(null)
  const trackGeneration = useCallback((next: PendingGeneration) => setPending(next), [])
  const clearGeneration = useCallback(() => setPending(null), [])
  return useMemo<FlashcardsValue>(() => ({ online, pending, trackGeneration, clearGeneration }), [online, pending, trackGeneration, clearGeneration])
}

/** The shared flashcard state. Must be used inside `WorkspaceProviders`. */
export function useFlashcards(): FlashcardsValue {
  return useFeatureContext(FlashcardsContext)
}

/**
 * Posts a new deck and follows it as the pending CREATE generation, so the deck screen
 * (`deck:new`) shows its progress. One idempotency key per press; the transport alone retries it.
 */
export function useStartDeck(): (request: DeckRequest) => Promise<DeckGeneration> {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { trackGeneration } = useFlashcards()
  return useCallback(async (request: DeckRequest) => {
    const accepted = await flashcardsApi.generate(request.scope, request.preferences, newIdempotencyKey())
    client.setQueryData(flashcardGenerationKey(user.id, accepted.generation.id), accepted.generation)
    trackGeneration({ jobId: accepted.generation.id, deckId: accepted.generation.artifactId, mode: 'CREATE', request })
    void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
    return accepted.generation
  }, [user.id, client, trackGeneration])
}

/** One-click retry for a FAILED flashcard deck from either the Space Study list or the failed deck page. */
export function useRetryFailedDeck() {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { navigate } = useNavigation()
  const startDeck = useStartDeck()
  const [retryingId, setRetryingId] = useState<string | null>(null)

  const retryFailedDeck = useCallback(async (artifact: Pick<Artifact, 'id' | 'title' | 'sourceNoteId' | 'spaceId'>) => {
    if (retryingId) return
    setRetryingId(artifact.id)
    try {
      const request = retryDeckRequest(artifact)
      await startDeck(request)
      // Clean up the old failed ghost deck so the Study list doesn't keep duplicate failed rows.
      await artifactsApi.remove(artifact.id).catch(() => {})
      void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
      navigate('deck:new')
    } finally {
      setRetryingId(null)
    }
  }, [retryingId, startDeck, client, user.id, navigate])

  return { retryingId, retryFailedDeck }
}

/** The generation request as posted, kept so "Try again" resends the same body with a new key. */
type PostedGeneration = DeckRequest

export type DeckGenerateValue = {
  online: boolean
  scopeKind: DeckScopeKind
  setScopeKind: (kind: DeckScopeKind) => void
  scope: DeckScopeSelection
  setNoteId: (noteId: string) => void
  setSpaceId: (spaceId: string) => void
  toggleSourceId: (sourceId: string) => void
  preferences: DeckPreferencesForm
  setPreferences: (patch: Partial<DeckPreferencesForm>) => void
  toggleCardType: (type: CardType) => void
  /** Notes, Spaces, and usable sources the picker draws. */
  noteOptions: { id: string; title: string }[]
  spaceOptions: { id: string; name: string }[]
  sourceOptions: SourceRecord[]
  optionsStatus: ListStatus
  scopeError: string | null
  /** Starts the generation and follows it. Stays on errors for the view to render. */
  generate: () => Promise<void>
  generating: boolean
  generateError: unknown
  clearGenerateError: () => void
  /** Tries the same request again with a fresh idempotency key (retries need a new key). */
  retryGenerate: () => Promise<void>
  generation: DeckGeneration | null
  generationStatus: ListStatus
  /** Live "N cards ready…" copy while the generation runs. */
  generationProgress: string | null
  /** A friendly failure once the generation stops, for the view to render with a retry. */
  generationFailure: unknown
  /** The completed deck id once the generation publishes it. */
  readyDeckId: string | null
  backToForm: () => void
}

/**
 * The new-deck screen: scope picker plus preferences, then the generation's
 * progress until the deck is ready to review. The form only draws this state.
 */
export function useDeckGenerate(): DeckGenerateValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { online, pending, clearGeneration } = useFlashcards()
  const { notes, status: notesStatus } = useNotes()
  const { spaces, status: spacesStatus } = useSpaces()
  const { sources, status: sourcesStatus } = useLibrary()

  const [scopeKind, setScopeKind] = useState<DeckScopeKind>('LIBRARY')
  const [noteId, setNoteId] = useState('')
  const [spaceId, setSpaceId] = useState('')
  const [sourceIds, setSourceIds] = useState<string[]>([])
  const [preferences, setPreferencesState] = useState<DeckPreferencesForm>(DEFAULT_DECK_PREFERENCES)
  const [posted, setPosted] = useState<PostedGeneration | null>(null)
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<unknown>(null)

  const scope: DeckScopeSelection = useMemo<DeckScopeSelection>(() => scopeKind === 'NOTE'
    ? { kind: 'NOTE', noteId }
    : scopeKind === 'SPACE'
      ? { kind: 'SPACE', spaceId }
      : scopeKind === 'SELECTED_SOURCES'
        ? { kind: 'SELECTED_SOURCES', sourceIds }
        : { kind: 'LIBRARY' }, [scopeKind, noteId, spaceId, sourceIds])

  const generationQuery = useQuery({
    queryKey: pending?.mode === 'CREATE' ? flashcardGenerationKey(user.id, pending.jobId) : ['flashcard-generation', user.id, 'idle'],
    queryFn: ({ signal }) => flashcardsApi.generation(pending?.jobId ?? '', signal),
    enabled: pending?.mode === 'CREATE',
    refetchInterval: (query) => (query.state.data && generationOutcome(query.state.data.state) === 'pending' ? FLASHCARD_GENERATION_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const generation = pending?.mode === 'CREATE' ? generationQuery.data ?? null : null
  // Always read generation.artifactId so duplicate reuse opens the live deck rather than a deleted placeholder ID.
  const readyDeckId = pending?.mode === 'CREATE' && generation && generationOutcome(generation.state) === 'ready' ? generation.artifactId : null

  useEffect(() => {
    if (!readyDeckId) return
    void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
  }, [readyDeckId, client, user.id])

  const startDeck = useStartDeck()
  const post = useCallback((scope: DeckScope, preferences: DeckPreferencesInput) => startDeck({ scope, preferences }), [startDeck])

  const generate = useCallback(async () => {
    const selection: DeckScopeSelection = scopeKind === 'NOTE'
      ? { kind: 'NOTE', noteId }
      : scopeKind === 'SPACE'
        ? { kind: 'SPACE', spaceId }
        : scopeKind === 'SELECTED_SOURCES'
          ? { kind: 'SELECTED_SOURCES', sourceIds }
          : { kind: 'LIBRARY' }
    const scope = buildDeckScope(selection)
    if (!scope || generating) return
    setGenerating(true)
    setGenerateError(null)
    try {
      const prefs = buildDeckPreferences(preferences)
      setPosted({ scope, preferences: prefs })
      await post(scope, prefs)
    } catch (failure) {
      setGenerateError(failure)
    } finally {
      setGenerating(false)
    }
  }, [scopeKind, noteId, spaceId, sourceIds, preferences, generating, post])

  // A deck started elsewhere (the Make flashcards button) carries its request on the pending generation.
  const lastRequest = posted ?? (pending?.mode === 'CREATE' ? pending.request ?? null : null)
  const retryGenerate = useCallback(async () => {
    if (!lastRequest || generating) return
    setGenerating(true)
    setGenerateError(null)
    try {
      await post(lastRequest.scope, lastRequest.preferences)
    } catch (failure) {
      setGenerateError(failure)
    } finally {
      setGenerating(false)
    }
  }, [lastRequest, generating, post])

  const setPreferences = useCallback((patch: Partial<DeckPreferencesForm>) => setPreferencesState((current) => ({ ...current, ...patch })), [])
  const toggleSourceId = useCallback((sourceId: string) => {
    setSourceIds((current) => (current.includes(sourceId) ? current.filter((id) => id !== sourceId) : [...current, sourceId].slice(0, 50)))
  }, [])
  const toggleCardType = useCallback((type: CardType) => {
    setPreferencesState((current) => ({ ...current, cardTypes: current.cardTypes.includes(type) ? current.cardTypes.filter((entry) => entry !== type) : [...current.cardTypes, type] }))
  }, [])
  const clearGenerateError = useCallback(() => setGenerateError(null), [])
  const backToForm = useCallback(() => { clearGeneration(); setGenerateError(null) }, [clearGeneration])

  return useMemo<DeckGenerateValue>(() => {
    const loading = notesStatus.loading || spacesStatus.loading || sourcesStatus.loading
    const error = notesStatus.error ?? spacesStatus.error ?? sourcesStatus.error
    return {
      online,
      scopeKind,
      setScopeKind,
      scope,
      setNoteId,
      setSpaceId,
      toggleSourceId,
      preferences,
      setPreferences,
      toggleCardType,
      noteOptions: notes.map((note) => ({ id: note.id, title: note.title || 'Untitled note' })),
      spaceOptions: spaces.filter((space) => space.status === 'ACTIVE').map((space) => ({ id: space.id, name: space.name })),
      sourceOptions: sources.filter(isUsableSource),
      optionsStatus: {
        loading,
        error,
        retry: () => { notesStatus.retry(); spacesStatus.retry(); sourcesStatus.retry() },
      },
      scopeError: scopeSelectionError(scope),
      generate,
      generating,
      generateError,
      clearGenerateError,
      retryGenerate,
      generation,
      generationStatus: {
        loading: generationQuery.isPending,
        error: generationQuery.isError ? generationQuery.error : null,
        retry: () => void generationQuery.refetch(),
      },
      generationProgress: generation && generationOutcome(generation.state) === 'pending' ? generationProgressCopy(generation) : null,
      generationFailure: generation && generationOutcome(generation.state) === 'failed' && generationFailureCode(generation)
        ? new ApiError(500, generationFailureCode(generation) as string, null, null)
        : null,
      readyDeckId,
      backToForm,
    }
  }, [online, scopeKind, scope, notes, spaces, sources, notesStatus, spacesStatus, sourcesStatus, preferences, setPreferences, toggleCardType, toggleSourceId, generate, generating, generateError, clearGenerateError, retryGenerate, generation, generationQuery, readyDeckId, backToForm])
}

export type DeckReviewValue = {
  online: boolean
  /** Every loaded due card, reviewed or not, in server order. */
  items: DueCard[]
  dueStatus: ListStatus
  /** True while the deck's cards are still being written; artifact status polls with a strict cap. */
  deckMaking: boolean
  /** True when the capped generation check finished while the deck is still generating. */
  deckMakingStalled: boolean
  /** Re-checks the artifact status manually (e.g. after polling paused). */
  recheckDeck: () => Promise<void>
  /** True while a manual "Check again" refetch is in flight. */
  checkingAgain: boolean
  /** Refetches due cards and artifact status cleanly with promise completion for UI feedback. */
  checkDueAgain: () => Promise<number>
  /** True when the deck's generation permanently failed. */
  deckFailed: boolean
  /** Failure code from the latest generation, if any. */
  deckFailureCode: string | null
  /** Retries a failed deck from its original note/Space scope and opens the generation screen. */
  retryDeck: () => Promise<void>
  retryingDeck: boolean
  /** Deletes a failed deck and returns to the Space. */
  deleteDeck: () => Promise<void>
  deletingDeck: boolean
  reviewedCount: number
  /** Bar width and the "3 of 20" label for this session. */
  progress: { percent: number; label: string }
  /** True once the answer is showing, so the card is turned over. */
  flipped: boolean
  /** True for the moment after a grade, while the card slides away. */
  leaving: boolean
  /** Back to the Space Study tab the deck lives in, or Home. */
  leave: () => void
  /** The card under review, or null when the loaded queue is done. */
  card: DueCard | null
  cardVersionId: string | null
  jumpTo: (cardId: string) => void
  reviewed: (cardId: string) => boolean
  /** Shows the answer, fetched once per card and never drawn stale. */
  reveal: () => void
  revealed: RevealedCard | null
  revealStatus: ListStatus
  grade: (rating: ReviewRating) => Promise<void>
  grading: ReviewRating | null
  gradeError: unknown
  clearGradeError: () => void
  /** True when the deck changed mid-review: the list refreshed, so grade the current card again. */
  gradeStale: boolean
  /** Replaces the card under review with a fresh one, after a confirm. */
  regenState: 'idle' | 'confirming' | 'working' | 'failed'
  requestRegen: () => void
  cancelRegen: () => void
  confirmRegen: () => Promise<void>
  regenError: unknown
  regenProgress: string | null
}

/**
 * Reviewing one deck: the due queue one card at a time, answer reveal, and
 * grading. Scheduling stays server-side; this only sends ratings and renders
 * what comes back. Never auto-submits a second rating after a conflict.
 */
const DECK_POLL_MS = 3_000
const DECK_POLL_MAX_CHECKS = 6
const DUE_MAX_RETRIES = 3
const CARD_EXIT_MS = 180

export function useDeckReview(deckId: string): DeckReviewValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { online, pending, trackGeneration, clearGeneration } = useFlashcards()
  const { openStudy } = useNavigation()
  const { retryingId, retryFailedDeck } = useRetryFailedDeck()
  const [pollChecks, setPollChecks] = useState(0)
  const [deletingDeck, setDeletingDeck] = useState(false)

  const artifactQuery = useQuery({
    queryKey: artifactKey(user.id, deckId),
    queryFn: ({ signal }) => artifactsApi.get(deckId, signal),
    refetchInterval: (query) => {
      const status = query.state.data?.status
      if (status !== 'GENERATING') return false
      if (pollChecks >= DECK_POLL_MAX_CHECKS) return false
      return DECK_POLL_MS
    },
    meta: { silentErrors: true },
  })

  useEffect(() => {
    if (artifactQuery.data?.status === 'GENERATING' && artifactQuery.dataUpdatedAt > 0) {
      setPollChecks((n) => n + 1)
    } else if (artifactQuery.data?.status && artifactQuery.data.status !== 'GENERATING') {
      setPollChecks(0)
    }
  }, [artifactQuery.data?.status, artifactQuery.dataUpdatedAt])

  const artifactStatus = artifactQuery.data?.status ?? null
  const deckMaking = artifactStatus === 'GENERATING'
  const deckMakingStalled = deckMaking && pollChecks >= DECK_POLL_MAX_CHECKS
  const deckFailed = artifactStatus === 'FAILED'
  const rawFailureCode = artifactQuery.data?.latestGeneration?.failureCode
  const deckFailureCode = typeof rawFailureCode === 'string' ? rawFailureCode : null
  const artifactReady = artifactStatus === 'READY' || artifactStatus === 'ARCHIVED'

  const leave = useCallback(() => openStudy(artifactSpaceId(artifactQuery.data, null)), [openStudy, artifactQuery.data])
  const recheckDeck = useCallback(async () => {
    setPollChecks(0)
    await artifactQuery.refetch()
  }, [artifactQuery])
  const retryingDeck = retryingId === deckId
  const retryDeck = useCallback(async () => {
    const current = artifactQuery.data
    await retryFailedDeck({
      id: deckId,
      title: current?.title ?? '',
      sourceNoteId: current?.sourceNoteId ?? null,
      spaceId: current?.spaceId ?? null,
    })
  }, [artifactQuery.data, deckId, retryFailedDeck])
  const deleteDeck = useCallback(async () => {
    if (deletingDeck) return
    setDeletingDeck(true)
    try {
      await artifactsApi.remove(deckId)
      void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
      void client.invalidateQueries({ queryKey: ['space-study'] })
      leave()
    } finally {
      setDeletingDeck(false)
    }
  }, [deletingDeck, deckId, client, user.id, leave])

  const dueQuery = useInfiniteQuery({
    queryKey: flashcardsDueKey(user.id, deckId),
    queryFn: ({ signal, pageParam }) => flashcardsApi.due(deckId, { limit: FLASHCARD_DUE_LIMIT, ...(pageParam ? { cursor: pageParam } : {}) }, signal),
    initialPageParam: '',
    getNextPageParam: (last) => dueNextCursor(last) ?? undefined,
    enabled: artifactReady,
    // Never retry 4xx errors (like 409 NOT_READY); cap transient 5xx/network retries at 3.
    retry: (count, error) => !(isApiError(error) && error.status >= 400 && error.status < 500) && count < DUE_MAX_RETRIES,
    retryDelay: (count) => Math.min(1000 * 2 ** count, 8000),
    meta: { silentErrors: true },
  })
  const pages = useMemo(() => dueQuery.data?.pages ?? [], [dueQuery.data])
  const items = useMemo(() => pages.flatMap((page: DueCards) => page.items), [pages])
  // The cursor pins one version across pages: every item shares the first page's version.
  const cardVersionId = pages[0]?.versionId ?? null

  const [reviewedIds, setReviewedIds] = useState<string[]>([])
  const [carriedReviewed, setCarriedReviewed] = useState(0)
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [requestedIds, setRequestedIds] = useState<string[]>([])
  const replacingCardIdRef = useRef<string | null>(null)
  const card = currentCard(items, reviewedIds, pickedId)
  const revealRequested = card !== null && cardVersionId !== null && requestedIds.includes(card.id)
  const revealQuery = useQuery({
    queryKey: card && cardVersionId ? flashcardRevealKey(user.id, deckId, cardVersionId, card.id) : ['flashcard-reveal', user.id, 'idle'],
    queryFn: ({ signal }) => flashcardsApi.reveal(deckId, cardVersionId ?? '', card?.id ?? '', signal),
    enabled: revealRequested,
    meta: { silentErrors: true },
  })
  const revealed = revealQuery.data && card && cardVersionId && isCurrentReveal(revealQuery.data, cardVersionId, card.id) ? revealQuery.data : null

  // Thinking time runs from the moment the current card appears. The effect stamps
  // it before any grading press can happen; 0 (never stamped) reads as "just now".
  const shownAt = useRef(0)
  useEffect(() => { shownAt.current = Date.now() }, [card?.id])

  const [grading, setGrading] = useState<ReviewRating | null>(null)
  const [gradeError, setGradeError] = useState<unknown>(null)
  const [gradeStale, setGradeStale] = useState(false)
  const [leaving, setLeaving] = useState(false)

  const refreshDue = useCallback((options?: { preserveSession?: boolean; keepCardId?: string | null }) => {
    if (options?.preserveSession) {
      setCarriedReviewed((prev) => prev + reviewedIds.length)
    } else {
      setCarriedReviewed(0)
    }
    setReviewedIds([])
    setRequestedIds([])
    setPickedId(options?.keepCardId ?? null)
    void client.invalidateQueries({ queryKey: flashcardsDueKey(user.id, deckId) })
  }, [client, user.id, deckId, reviewedIds.length])

  useEffect(() => {
    if (!revealQuery.isError) return
    if (isApiError(revealQuery.error, 'FLASHCARD_VERSION_NOT_FOUND') || isApiError(revealQuery.error, 'FLASHCARD_NOT_FOUND')) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- refresh due queue when the active deck version changed
      refreshDue()
    }
  }, [revealQuery.isError, revealQuery.error, refreshDue])

  const grade = useCallback(async (rating: ReviewRating) => {
    if (!card || !cardVersionId || grading) return
    setGrading(rating)
    setGradeError(null)
    setGradeStale(false)
    try {
      // One key per grading press; a same-key retry replays the same review.
      await flashcardsApi.review(deckId, reviewInput(cardVersionId, card, rating, clampElapsedMs(shownAt.current || Date.now(), Date.now())), newIdempotencyKey())
      // A short slide-out before the next card; skipped when the learner prefers reduced motion.
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setLeaving(true)
        await new Promise((resolve) => setTimeout(resolve, CARD_EXIT_MS))
      }
      setReviewedIds((current) => (current.includes(card.id) ? current : [...current, card.id]))
      setPickedId(null)
    } catch (failure) {
      if (isApiError(failure, 'FLASHCARD_VERSION_CHANGED') || isApiError(failure, 'FLASHCARD_REVIEW_CONFLICT')) {
        // The deck moved on: refresh and let the learner grade the current card again.
        setGradeStale(true)
        refreshDue()
      }
      setGradeError(failure)
    } finally {
      setLeaving(false)
      setGrading(null)
    }
  }, [card, cardVersionId, grading, deckId, refreshDue])

  const reveal = useCallback(() => {
    if (!card || !online) return
    setRequestedIds((current) => (current.includes(card.id) ? current : [...current, card.id]))
  }, [card, online])
  const jumpTo = useCallback((cardId: string) => {
    if (grading) return
    setPickedId(cardId)
  }, [grading])
  const reviewed = useCallback((cardId: string) => reviewedIds.includes(cardId), [reviewedIds])
  const flipped = revealed !== null

  // Keys: Space/Enter flip, 1-4 grade, Esc leaves. Ignored while a dialog is open or a control has focus.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (document.querySelector('dialog[open]')) return
      const target = event.target instanceof HTMLElement ? event.target : null
      const typing = target?.closest('input, textarea, select, [contenteditable="true"]') != null
      const onControl = target?.closest('button, a, summary') != null
      if (typing) return
      const action = reviewKeyAction(event.key, flipped)
      if (!action) return
      if (action.kind === 'flip' && onControl) return
      if (action.kind === 'leave' && document.querySelector('details[open]')) return
      event.preventDefault()
      if (action.kind === 'leave') leave()
      else if (action.kind === 'flip') reveal()
      else void grade(action.rating)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flipped, leave, reveal, grade])
  const clearGradeError = useCallback(() => { setGradeError(null); setGradeStale(false) }, [])

  const regenMachine = useMachine(confirmActionMachine, { tag: 'idle', error: null })
  const regenPending = pending?.mode === 'REGENERATE' && pending.deckId === deckId ? pending : null
  const regenQuery = useQuery({
    queryKey: regenPending ? flashcardGenerationKey(user.id, regenPending.jobId) : ['flashcard-generation', user.id, 'idle'],
    queryFn: ({ signal }) => flashcardsApi.generation(regenPending?.jobId ?? '', signal),
    enabled: regenPending !== null,
    refetchInterval: (query) => (query.state.data && generationOutcome(query.state.data.state) === 'pending' ? FLASHCARD_GENERATION_POLL_MS : false),
    meta: { silentErrors: true },
  })
  const regenGeneration = regenPending ? regenQuery.data ?? null : null
  const regenOutcome = regenGeneration ? generationOutcome(regenGeneration.state) : null

  // A finished replacement publishes a new version: follow it with a fresh due list.
  useEffect(() => {
    if (!regenPending || regenOutcome === 'pending' || regenOutcome === null) return
    if (regenOutcome === 'ready') {
      const replacedId = replacingCardIdRef.current
      replacingCardIdRef.current = null
      clearGeneration()
      regenMachine.dispatch({ type: 'SUCCEED' })
      // eslint-disable-next-line react-hooks/set-state-in-effect -- preserve session count and stay on replaced card
      refreshDue({ preserveSession: true, keepCardId: replacedId })
    } else {
      clearGeneration()
      const code = regenGeneration ? generationFailureCode(regenGeneration) : null
      regenMachine.dispatch({ type: 'FAIL', error: code ? new ApiError(500, code, null, null) : null })
    }
  }, [regenPending, regenOutcome, regenGeneration, clearGeneration, regenMachine.dispatch, refreshDue])

  const requestRegen = useCallback(() => regenMachine.dispatch({ type: 'REQUEST' }), [regenMachine.dispatch])
  const cancelRegen = useCallback(() => regenMachine.dispatch({ type: 'CANCEL' }), [regenMachine.dispatch])
  const confirmRegen = useCallback(async () => {
    if (!card || regenMachine.state.tag === 'working' || grading) return
    const run = regenMachine.beginEpoch()
    replacingCardIdRef.current = card.id
    regenMachine.dispatch({ type: 'CONFIRM' })
    try {
      const accepted = await flashcardsApi.regenerate(deckId, [card.id], newIdempotencyKey())
      if (!run.isCurrent()) return
      client.setQueryData(flashcardGenerationKey(user.id, accepted.generation.id), accepted.generation)
      trackGeneration({ jobId: accepted.generation.id, deckId, mode: 'REGENERATE' })
    } catch (failure) {
      if (!run.isCurrent()) return
      if (isApiError(failure, 'FLASHCARD_VERSION_CHANGED') || isApiError(failure, 'FLASHCARD_DECK_NOT_READY')) refreshDue()
      regenMachine.dispatch({ type: 'FAIL', error: failure })
    }
  }, [card, regenMachine, grading, deckId, user.id, client, trackGeneration, refreshDue])

  const checkDueAgain = useCallback(async () => {
    const [artRes] = await Promise.all([
      artifactQuery.refetch(),
      dueQuery.refetch(),
    ])
    const refreshed = artRes.data?.status === 'READY' || artRes.data?.status === 'ARCHIVED'
      ? await dueQuery.refetch()
      : null
    const freshPages = refreshed?.data?.pages ?? dueQuery.data?.pages ?? []
    return freshPages.reduce((sum, page) => sum + page.items.length, 0)
  }, [artifactQuery, dueQuery])

  const checkingAgain = artifactQuery.isFetching || dueQuery.isFetching

  return useMemo<DeckReviewValue>(() => ({
    online,
    deckMaking,
    deckMakingStalled,
    recheckDeck,
    checkingAgain,
    checkDueAgain,
    deckFailed,
    deckFailureCode,
    retryDeck,
    retryingDeck,
    deleteDeck,
    deletingDeck,
    items,
    dueStatus: {
      loading: artifactQuery.isPending || (artifactReady && dueQuery.isPending),
      error: artifactQuery.isError ? artifactQuery.error : dueQuery.isError ? dueQuery.error : null,
      retry: () => { if (artifactQuery.isError) void artifactQuery.refetch(); else void dueQuery.refetch() },
      hasMore: dueQuery.hasNextPage,
      loadMore: () => void dueQuery.fetchNextPage(),
      loadingMore: dueQuery.isFetchingNextPage,
    },
    reviewedCount: carriedReviewed + reviewedIds.length,
    progress: reviewProgress(carriedReviewed + reviewedIds.length, carriedReviewed + items.length),
    flipped,
    leaving,
    leave,
    card,
    cardVersionId,
    jumpTo,
    reviewed,
    reveal,
    revealed,
    revealStatus: {
      // A reveal that was never asked for is a disabled query, which React Query reports as pending:
      // only a requested reveal counts as loading, or "Show answer" never appears.
      loading: revealRequested && revealQuery.isPending,
      error: revealQuery.isError ? revealQuery.error : null,
      retry: () => void revealQuery.refetch(),
    },
    grade,
    grading,
    gradeError,
    clearGradeError,
    gradeStale,
    regenState: regenMachine.state.tag,
    requestRegen,
    cancelRegen,
    confirmRegen,
    regenError: regenMachine.state.error ?? (regenQuery.isError ? regenQuery.error : null) ?? (regenOutcome === 'failed' && regenGeneration && generationFailureCode(regenGeneration) ? new ApiError(500, generationFailureCode(regenGeneration) as string, null, null) : null),
    regenProgress: regenPending && regenOutcome === 'pending' ? 'Writing replacement cards…' : null,
  }), [online, deckMaking, deckMakingStalled, recheckDeck, checkingAgain, checkDueAgain, deckFailed, deckFailureCode, retryDeck, retryingDeck, deleteDeck, deletingDeck, artifactQuery, artifactReady, items, dueQuery, carriedReviewed, reviewedIds, flipped, leaving, leave, card, cardVersionId, jumpTo, reviewed, reveal, revealed, revealQuery, grade, grading, gradeError, clearGradeError, gradeStale, regenMachine.state, requestRegen, cancelRegen, confirmRegen, regenQuery, regenOutcome, regenGeneration, regenPending])
}
