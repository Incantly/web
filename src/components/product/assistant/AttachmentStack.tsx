'use client'

import { useEffect, useRef, useState } from 'react'
import type { ChatBlockAttachment, ChatSelection } from '@/hooks/use-assistant'
import { AppIcon } from '../AppIcon'

export function AttachmentStack({
  blockAttachments,
  selections,
  onRemoveBlock,
  onRemoveSelection,
  onClearAll,
}: {
  blockAttachments: readonly ChatBlockAttachment[]
  selections: readonly ChatSelection[]
  onRemoveBlock: (targetId: string) => void
  onRemoveSelection: (index: number) => void
  onClearAll?: () => void
}) {
  const total = blockAttachments.length + selections.length
  const [expanded, setExpanded] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const isExpanded = expanded && total >= 2

  useEffect(() => {
    if (!isExpanded) return
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setExpanded(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setExpanded(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [isExpanded])

  if (total === 0) return null

  // Single attachment: clean single card
  if (total === 1) {
    const onlyBlock = blockAttachments[0]
    if (onlyBlock) {
      return (
        <div
          data-block-attachment-chip="true"
          className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-default/60 bg-surface py-1.5 pl-2 pr-0.5"
        >
          {onlyBlock.thumbnailDataUrl ? (
            <img
              src={onlyBlock.thumbnailDataUrl}
              alt={onlyBlock.title}
              className="h-9 w-12 shrink-0 rounded-lg border border-default bg-canvas object-contain"
            />
          ) : (
            <AppIcon
              name={onlyBlock.kind === 'figure' ? 'sparkles' : 'code'}
              className="ml-1 size-3.5 shrink-0 text-muted"
            />
          )}
          <p className="min-w-0 flex-1 truncate py-0.5 text-xs leading-4 text-muted">
            <span className="block truncate font-medium text-foreground">
              {onlyBlock.kind === 'figure' ? onlyBlock.title : 'Mermaid diagram'}
            </span>
            <span className="block text-[0.68rem] text-muted">
              {onlyBlock.kind === 'figure' ? (onlyBlock.is3D ? '3D Figure' : 'Figure') : 'Diagram'}
            </span>
          </p>
          <button
            type="button"
            onClick={() => onRemoveBlock(onlyBlock.targetId)}
            aria-label={`Remove ${onlyBlock.title}`}
            className="-my-1 grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:text-foreground"
          >
            <AppIcon name="close" className="size-3.5" />
          </button>
        </div>
      )
    }

    const onlySel = selections[0]!
    return (
      <div
        data-selection-attachment-chip="true"
        className="flex w-full min-w-0 items-start gap-2 rounded-xl border border-default/60 bg-surface py-1.5 pl-2.5 pr-0.5"
      >
        <AppIcon name="quote" className="mt-1 size-3.5 shrink-0 text-muted" />
        <p className="min-w-0 flex-1 py-0.5 text-xs leading-5 text-muted">
          <span className="font-medium text-foreground">Selected text</span>
          <span className="ml-1.5 line-clamp-2 break-words">{onlySel.quote}</span>
        </p>
        <button
          type="button"
          onClick={() => onRemoveSelection(0)}
          aria-label="Remove selected text"
          className="-my-1 grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:text-foreground"
        >
          <AppIcon name="close" className="size-3.5" />
        </button>
      </div>
    )
  }

  // 2+ attachments: layered paper stack that pops up when clicked
  const topBlock = blockAttachments[blockAttachments.length - 1]
  const topSel = selections[selections.length - 1]
  const summaryParts: string[] = []
  if (blockAttachments.length > 0) {
    summaryParts.push(`${blockAttachments.length} ${blockAttachments.length === 1 ? 'visual' : 'visuals'}`)
  }
  if (selections.length > 0) {
    summaryParts.push(`${selections.length} ${selections.length === 1 ? 'note quote' : 'note quotes'}`)
  }

  return (
    <div ref={containerRef} data-attachment-paper-stack="true" className="relative w-full pt-2.5">
      {/* Popped-up expanded deck of all stacked sheets */}
      {isExpanded ? (
        <div
          data-attachment-stack-popover="true"
          role="region"
          aria-label="Stacked attachments"
          className="absolute bottom-full left-0 right-0 z-30 mb-2 max-h-72 overflow-y-auto rounded-2xl border border-default bg-raised p-2 shadow-xl animate-[menu-in_160ms_ease-out] motion-reduce:animate-none"
        >
          <div className="mb-1.5 flex items-center justify-between px-1.5">
            <span className="text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-subtle">
              Attached ({total})
            </span>
            {onClearAll ? (
              <button
                type="button"
                onClick={() => {
                  setExpanded(false)
                  onClearAll()
                }}
                className="rounded-md px-1.5 py-0.5 text-[0.7rem] font-medium text-muted transition-colors hover:bg-surface hover:text-foreground"
              >
                Clear all
              </button>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            {blockAttachments.map((att) => (
              <div
                key={att.targetId}
                data-block-attachment-chip="true"
                className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-default/60 bg-surface py-1.5 pl-2 pr-1"
              >
                {att.thumbnailDataUrl ? (
                  <img
                    src={att.thumbnailDataUrl}
                    alt={att.title}
                    className="h-9 w-12 shrink-0 rounded-lg border border-default bg-canvas object-contain"
                  />
                ) : (
                  <AppIcon
                    name={att.kind === 'figure' ? 'sparkles' : 'code'}
                    className="ml-1 size-3.5 shrink-0 text-muted"
                  />
                )}
                <p className="min-w-0 flex-1 truncate text-xs leading-4 text-muted">
                  <span className="block truncate font-medium text-foreground">
                    {att.kind === 'figure' ? att.title : 'Mermaid diagram'}
                  </span>
                  <span className="block text-[0.68rem] text-muted">
                    {att.kind === 'figure' ? (att.is3D ? '3D Figure' : 'Figure') : 'Diagram'}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => onRemoveBlock(att.targetId)}
                  aria-label={`Remove ${att.title}`}
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-foreground"
                >
                  <AppIcon name="close" className="size-3.5" />
                </button>
              </div>
            ))}

            {selections.map((sel, idx) => (
              <div
                key={`${sel.ranges[0]?.nodeId ?? 'sel'}-${sel.ranges[0]?.from ?? idx}-${idx}`}
                data-selection-attachment-chip="true"
                className="flex w-full min-w-0 items-start gap-2 rounded-xl border border-default/60 bg-surface py-1.5 pl-2.5 pr-1"
              >
                <AppIcon name="quote" className="mt-1 size-3.5 shrink-0 text-muted" />
                <p className="min-w-0 flex-1 py-0.5 text-xs leading-5 text-muted">
                  <span className="font-medium text-foreground">Linked text {idx + 1}</span>
                  <span className="ml-1.5 line-clamp-2 break-words">{sel.quote}</span>
                </p>
                <button
                  type="button"
                  onClick={() => onRemoveSelection(idx)}
                  aria-label={`Remove selected text ${idx + 1}`}
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-foreground"
                >
                  <AppIcon name="close" className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Back paper sheets peeking out from behind the front card */}
      {total >= 3 ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-0 h-4 rounded-t-xl border border-default/55 bg-surface/65 shadow-xs"
        />
      ) : null}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-2 top-1 h-4 rounded-t-xl border border-default/75 bg-surface/85 shadow-xs"
      />

      {/* Front paper sheet button */}
      <button
        type="button"
        data-attachment-stack-trigger="true"
        aria-expanded={isExpanded}
        onClick={() => setExpanded((open) => !open)}
        className="relative z-10 flex w-full min-w-0 items-center gap-2.5 rounded-xl border border-default bg-surface px-2.5 py-2 text-left shadow-sm transition-colors hover:border-strong hover:bg-surface/95"
      >
        {topBlock?.thumbnailDataUrl ? (
          <img
            src={topBlock.thumbnailDataUrl}
            alt={topBlock.title}
            className="h-9 w-12 shrink-0 rounded-lg border border-default bg-canvas object-contain"
          />
        ) : (
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-raised text-muted">
            <AppIcon name={topBlock ? (topBlock.kind === 'figure' ? 'sparkles' : 'code') : 'quote'} className="size-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-medium text-foreground">
              {topSel ? topSel.quote : topBlock?.title}
            </span>
          </div>
          <p className="mt-0.5 text-[0.7rem] text-muted">
            {summaryParts.join(' · ')} — click to view or remove
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-raised px-2 py-0.5 text-[0.7rem] font-semibold text-foreground">
          {total}
          <AppIcon
            name="chevron"
            className={`size-3 text-muted transition-transform duration-200 ${isExpanded ? 'rotate-90' : '-rotate-90'}`}
          />
        </span>
      </button>
    </div>
  )
}
