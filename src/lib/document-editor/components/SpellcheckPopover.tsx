'use client'

import { useEffect, useRef } from 'react'
import type { Editor } from '@tiptap/core'
import {
  applySpellcheckFix,
  type ActiveSpellcheckPopover,
} from '../spellcheckExtension'

export interface SpellcheckPopoverProps {
  editor: Editor | null
  active: ActiveSpellcheckPopover | null
  onClose: () => void
  onIgnore: (word: string) => void
  onAddToDictionary: (word: string) => void
}

/**
 * Floating click-to-fix popover for spelling and grammar underlines.
 * Registers window listeners ONLY while open and removes every listener
 * deterministically on close or unmount.
 */
export function SpellcheckPopover({
  editor,
  active,
  onClose,
  onIgnore,
  onAddToDictionary,
}: SpellcheckPopoverProps) {
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!active) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      if (popoverRef.current?.contains(target)) return
      if (target.closest?.('[data-lint-id]')) return
      onCloseRef.current()
    }
    const onScroll = () => {
      onCloseRef.current()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('scroll', onScroll, true)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [active])

  if (!active || !editor || editor.isDestroyed) return null

  const { lint, rect } = active
  const { issue } = lint
  const isSpelling = issue.severity === 'spelling'

  // Position cleanly below the underlined word, clamped within viewport width.
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768
  const popoverWidth = 280
  const left = Math.max(12, Math.min(rect.left, viewportW - popoverWidth - 12))
  const openAbove = rect.bottom + 180 > viewportH && rect.top > 180
  const top = openAbove ? Math.max(12, rect.top - 8) : Math.min(viewportH - 12, rect.bottom + 8)

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`${issue.kindPretty} suggestion`}
      data-spellcheck-popover="true"
      style={{
        position: 'fixed',
        left: `${left}px`,
        top: `${top}px`,
        transform: openAbove ? 'translateY(-100%)' : undefined,
        width: `${popoverWidth}px`,
        zIndex: 60,
      }}
      className="rounded-2xl border border-default bg-raised/95 p-3 shadow-lg backdrop-blur-md"
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={`size-2 shrink-0 rounded-full ${isSpelling ? 'bg-[#e5484d]' : 'bg-[#2B62D9]'}`}
        />
        <span className="text-xs font-semibold text-foreground">{issue.kindPretty}</span>
      </div>
      <p className="mt-1 text-xs leading-5 text-muted">{issue.message}</p>

      {issue.suggestions.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {issue.suggestions.map((suggestion, index) => {
            const label =
              suggestion.kind === 'remove'
                ? 'Remove'
                : suggestion.replacement || '(empty)'
            return (
              <button
                key={`${suggestion.kind}:${suggestion.replacement}:${index}`}
                type="button"
                onClick={() => {
                  applySpellcheckFix(editor, lint, suggestion)
                  onClose()
                }}
                className="inline-flex min-h-7 items-center rounded-lg border border-default bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-[#2B62D9]/50 hover:bg-[#2B62D9]/10 hover:text-[#2B62D9]"
              >
                {label}
              </button>
            )
          })}
        </div>
      ) : null}

      <div className="mt-2.5 flex items-center gap-2 border-t border-default pt-2">
        <button
          type="button"
          onClick={() => {
            onIgnore(issue.problemText)
            onClose()
          }}
          className="rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-foreground"
        >
          Ignore
        </button>
        {isSpelling && issue.problemText.trim().length > 0 ? (
          <button
            type="button"
            onClick={() => {
              onAddToDictionary(issue.problemText)
              onClose()
            }}
            className="rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-foreground"
          >
            Add to dictionary
          </button>
        ) : null}
      </div>
    </div>
  )
}
