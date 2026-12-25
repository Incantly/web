'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppIcon } from '../AppIcon'

export interface BulkSelectionState {
  /** Whether selection checkboxes are shown (either toggled on or ≥ 1 item selected). */
  active: boolean
  /** Count of currently selected visible items. */
  count: number
  /** Ordered list of selected IDs that are currently visible. */
  selectedVisibleIds: string[]
  /** Whether every visible item is currently selected. */
  allSelected: boolean
  /** Whether some (but not all) visible items are selected. */
  someSelected: boolean
  isSelected: (id: string) => boolean
  toggle: (id: string, shiftKey?: boolean) => void
  toggleAll: () => void
  enter: () => void
  clear: () => void
}

/**
 * Reusable multi-select state for list/grid views.
 * Supports single toggle, Shift+Click range selection, Select All on visible items, and Escape to clear.
 */
export function useBulkSelection(visibleIds: string[]): BulkSelectionState {
  const [selectMode, setSelectMode] = useState(false)
  const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set())
  const anchorRef = useRef<string | null>(null)

  const visibleSet = useMemo(() => new Set(visibleIds), [visibleIds])
  const selectedVisibleIds = useMemo(
    () => visibleIds.filter((id) => selectedSet.has(id)),
    [visibleIds, selectedSet],
  )
  const count = selectedVisibleIds.length
  const allSelected = visibleIds.length > 0 && count === visibleIds.length
  const someSelected = count > 0 && count < visibleIds.length
  const active = selectMode || count > 0

  const clear = useCallback(() => {
    setSelectMode(false)
    setSelectedSet(new Set())
    anchorRef.current = null
  }, [])

  const enter = useCallback(() => {
    setSelectMode(true)
  }, [])

  const isSelected = useCallback(
    (id: string) => selectedSet.has(id) && visibleSet.has(id),
    [selectedSet, visibleSet],
  )

  const toggle = useCallback(
    (id: string, shiftKey = false) => {
      setSelectedSet((prev) => {
        const next = new Set(prev)
        if (shiftKey && anchorRef.current && anchorRef.current !== id) {
          const from = visibleIds.indexOf(anchorRef.current)
          const to = visibleIds.indexOf(id)
          if (from !== -1 && to !== -1) {
            const [start, end] = from < to ? [from, to] : [to, from]
            const shouldSelect = !prev.has(id)
            for (let i = start; i <= end; i += 1) {
              const targetId = visibleIds[i]!
              if (shouldSelect) next.add(targetId)
              else next.delete(targetId)
            }
            anchorRef.current = id
            return next
          }
        }
        if (next.has(id)) next.delete(id)
        else next.add(id)
        anchorRef.current = id
        return next
      })
    },
    [visibleIds],
  )

  const toggleAll = useCallback(() => {
    setSelectMode(true)
    setSelectedSet((prev) => {
      const everyVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => prev.has(id))
      if (everyVisibleSelected) {
        const next = new Set(prev)
        for (const id of visibleIds) next.delete(id)
        return next
      }
      const next = new Set(prev)
      for (const id of visibleIds) next.add(id)
      return next
    })
  }, [visibleIds])

  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        clear()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, clear])

  return {
    active,
    count,
    selectedVisibleIds,
    allSelected,
    someSelected,
    isSelected,
    toggle,
    toggleAll,
    enter,
    clear,
  }
}

/**
 * Runs async operations in bounded concurrent batches so bulk deletes stay responsive
 * without overwhelming per-user rate limits.
 */
export async function runBatched<T>(
  items: T[],
  worker: (item: T) => Promise<unknown>,
  concurrency = 5,
): Promise<{ succeeded: number; failed: Array<{ item: T; error: unknown }> }> {
  let succeeded = 0
  const failed: Array<{ item: T; error: unknown }> = []
  for (let i = 0; i < items.length; i += concurrency) {
    const slice = items.slice(i, i + concurrency)
    const results = await Promise.allSettled(slice.map((item) => worker(item)))
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        succeeded += 1
      } else {
        failed.push({ item: slice[index]!, error: result.reason })
      }
    })
  }
  return { succeeded, failed }
}

/** Accessible selection checkbox used on list rows, table headers, and grid cards. */
export function SelectionCheckbox({
  checked,
  indeterminate = false,
  onToggle,
  label,
  variant = 'row',
  alwaysVisible = false,
}: {
  checked: boolean
  indeterminate?: boolean
  onToggle: (shiftKey: boolean) => void
  label: string
  variant?: 'row' | 'card'
  alwaysVisible?: boolean
}) {
  const isCard = variant === 'card'
  const visibleClass =
    checked || indeterminate || alwaysVisible
      ? 'opacity-100'
      : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100'

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={label}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onToggle(event.shiftKey)
      }}
      className={`grid shrink-0 place-items-center border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
        isCard ? 'size-6 rounded-full shadow-sm' : 'size-5 rounded-md'
      } ${
        checked || indeterminate
          ? 'border-button bg-button text-inverse'
          : 'border-strong bg-raised/95 text-transparent hover:border-button'
      } ${visibleClass}`}
    >
      {indeterminate ? (
        <span className="h-0.5 w-2.5 rounded-full bg-current" aria-hidden="true" />
      ) : checked ? (
        <AppIcon name="check" className={isCard ? 'size-3.5' : 'size-3'} />
      ) : null}
    </button>
  )
}

/** Subtle toggle button in headers to enter or exit multi-select mode (handy on touch devices too). */
export function SelectToggleButton({
  active,
  onToggle,
  disabled = false,
}: {
  active: boolean
  onToggle: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={active}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-[0.625rem] border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 ${
        active
          ? 'border-button bg-button/10 text-button'
          : 'border-default bg-surface text-foreground hover:bg-raised'
      }`}
    >
      <AppIcon name="checkCircle" className="size-4" />
      {active ? 'Done' : 'Select'}
    </button>
  )
}

/** Sticky bar shown while multi-select is active, with Select All, selection count, and Delete. */
export function BulkActionBar({
  selection,
  totalCount,
  deleteLabel = 'Move to Trash',
  busy = false,
  error = null,
  onClearError,
  onRequestDelete,
}: {
  selection: BulkSelectionState
  totalCount: number
  deleteLabel?: string
  busy?: boolean
  error?: string | null
  onClearError?: () => void
  onRequestDelete: () => void
}) {
  if (!selection.active && !error) return null

  return (
    <div className="sticky top-2 z-20 mb-4 space-y-2">
      {selection.active ? (
        <div
          role="region"
          aria-label="Bulk selection actions"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-default bg-raised/95 px-3.5 py-2.5 shadow-md backdrop-blur"
        >
          <div className="flex items-center gap-3">
            <SelectionCheckbox
              checked={selection.allSelected}
              indeterminate={selection.someSelected}
              onToggle={() => selection.toggleAll()}
              label={selection.allSelected ? 'Deselect all' : `Select all ${totalCount} items`}
              alwaysVisible
            />
            <button
              type="button"
              onClick={selection.toggleAll}
              disabled={busy || totalCount === 0}
              className="text-sm font-medium text-foreground hover:text-button disabled:opacity-50"
            >
              {selection.allSelected ? 'Deselect all' : `Select all (${totalCount})`}
            </button>
            <span className="text-xs text-muted">
              {selection.count === 0 ? 'Click items to select' : `${selection.count} selected`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRequestDelete}
              disabled={busy || selection.count === 0}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-danger px-3 text-xs font-semibold text-inverse transition-colors hover:bg-danger/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <AppIcon name="trash" className="size-3.5" />
              {busy
                ? 'Deleting…'
                : selection.count > 0
                  ? `${deleteLabel} (${selection.count})`
                  : deleteLabel}
            </button>
            <button
              type="button"
              onClick={selection.clear}
              disabled={busy}
              className="inline-flex min-h-9 items-center rounded-lg px-2.5 text-xs font-medium text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger bg-danger-surface px-4 py-2.5 text-sm text-danger"
        >
          <span className="min-w-0 flex-1">{error}</span>
          {onClearError ? (
            <button
              type="button"
              onClick={onClearError}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold hover:bg-raised"
            >
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
