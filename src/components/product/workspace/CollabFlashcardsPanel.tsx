'use client'

import { useEffect, useState } from 'react'
import { AppIcon } from '../AppIcon'
import { UserAvatar } from './UserAvatar'
import { SidePanel } from './sidePanel'
import { buttonQuiet } from './ui'
import { apiErrorMessage } from '../../../lib/api/errors'
import {
  getFlashcardTeamProgress,
  seedMyFlashcards,
  updateFlashcardCuration,
  type FlashcardTeamProgressDto,
} from '../../../lib/api/collabStudy'

interface CollabFlashcardsPanelProps {
  deckId: string
  /** Card IDs currently loaded in the deck so collaborators auto-seed their fresh per-user schedule. */
  cardIds?: string[]
  /** Currently active card ID in the review queue (to offer one-click include/exclude). */
  activeCardId?: string | null
  onCurationChanged?: (excludedCardIds: string[]) => void
}

/**
 * Compact top-bar trigger sitting side-by-side with `Queue`, opening a right-side
 * `SidePanel` for Shared Deck curation (include/exclude cards) & Team Mastery.
 */
export function CollabFlashcardsPanel({
  deckId,
  cardIds,
  activeCardId,
  onCurationChanged,
}: CollabFlashcardsPanelProps) {
  const [data, setData] = useState<FlashcardTeamProgressDto | null>(null)
  const [open, setOpen] = useState(false)
  const [busyCard, setBusyCard] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getFlashcardTeamProgress(deckId)
      .then(async (res) => {
        if (!active) return
        setData(res)
        if (cardIds && cardIds.length > 0) {
          await seedMyFlashcards(deckId, cardIds).catch(() => {})
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [deckId, cardIds?.length])

  if (!data) return null

  const excludedSet = new Set(data.excludedCardIds ?? [])
  const activeExcluded = activeCardId ? excludedSet.has(activeCardId) : false
  const totalMastered = (data.cards ?? []).reduce((sum, c) => sum + (c.mastered ?? 0), 0)
  const totalExcluded = excludedSet.size

  const toggleExcludeCard = async (cardId: string) => {
    if (!data.canEdit || busyCard) return
    setBusyCard(cardId)
    setError(null)
    const nextExcluded = excludedSet.has(cardId)
      ? (data.excludedCardIds ?? []).filter((id) => id !== cardId)
      : [...(data.excludedCardIds ?? []), cardId]
    try {
      const res = await updateFlashcardCuration(deckId, nextExcluded)
      setData((prev) =>
        prev ? { ...prev, excludedCardIds: res.excludedCardIds ?? [] } : prev,
      )
      onCurationChanged?.(res.excludedCardIds ?? [])
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusyCard(null)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={buttonQuiet}
        aria-label="Toggle shared deck & team mastery"
      >
        <AppIcon name="card" className="size-4 text-[#2B62D9] dark:text-[#7BA7FF]" />
        <span className="hidden sm:inline">Team</span>
      </button>

      <SidePanel
        open={open}
        onClose={() => setOpen(false)}
        title="Shared deck"
        description={`${totalMastered} mastered across group${totalExcluded > 0 ? ` · ${totalExcluded} excluded` : ''}`}
      >
        <div className="space-y-4">
          {data.canEdit && activeCardId ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-default bg-surface px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">Current card ({activeCardId})</p>
                <p className="text-[11px] text-muted">
                  {activeExcluded ? 'Excluded from shared review' : 'Included in shared deck'}
                </p>
              </div>
              <button
                type="button"
                disabled={busyCard === activeCardId}
                onClick={() => void toggleExcludeCard(activeCardId)}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeExcluded
                    ? 'border-[#2B62D9] bg-[#2B62D9]/15 text-[#2B62D9] dark:text-[#7BA7FF]'
                    : 'border-default bg-raised text-muted hover:text-foreground'
                }`}
              >
                {busyCard === activeCardId
                  ? 'Saving…'
                  : activeExcluded
                    ? 'Include'
                    : 'Exclude'}
              </button>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-xl border border-danger/40 bg-danger-surface px-3 py-2 text-xs text-danger">
              {error}
            </p>
          ) : null}

          {(data.participants ?? []).length > 0 ? (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-subtle">
                Team mastery
              </p>
              <ul className="space-y-1.5">
                {(data.participants ?? []).map((p) => (
                  <li
                    key={p.user.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-default/70 bg-surface px-3 py-2 text-xs"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <UserAvatar seed={p.user.id} name={p.user.name} imageUrl={p.user.avatarUrl} sizeClassName="size-5" />
                      <span className="truncate font-medium text-foreground">{p.user.name}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">
                      {p.mastered}/{p.total} mastered
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-subtle">
              Cards ({(data.cards ?? []).length})
            </p>
            {(data.cards ?? []).length === 0 ? (
              <p className="text-xs text-subtle">
                No reviews yet — as you and collaborators study this deck, each person’s independent mastery appears here.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {(data.cards ?? []).map((card) => {
                  const isExcluded = excludedSet.has(card.cardId)
                  return (
                    <li
                      key={card.cardId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-default/70 bg-surface px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold uppercase text-foreground">
                            {card.cardId}
                          </span>
                          {isExcluded ? (
                            <span className="rounded bg-danger-surface px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                              Excluded
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {card.mastered} mastered · {card.learning} learning · {card.reviewedBy} reviewed
                        </p>
                      </div>
                      {data.canEdit ? (
                        <button
                          type="button"
                          disabled={busyCard === card.cardId}
                          onClick={() => void toggleExcludeCard(card.cardId)}
                          className="shrink-0 rounded-md border border-default bg-raised px-2 py-1 text-[11px] text-muted hover:text-foreground"
                        >
                          {isExcluded ? 'Include' : 'Exclude'}
                        </button>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      </SidePanel>
    </>
  )
}
