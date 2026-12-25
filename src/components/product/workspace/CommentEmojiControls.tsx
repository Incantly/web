'use client'

import { useEffect, useRef, useState } from 'react'
import { EmojiPicker } from 'frimousse'
import type { CommentData } from '@liveblocks/client'

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '🎉', '😂', '👀', '🚀', '👏'] as const

interface EmojiPickerPopoverProps {
  onSelect: (emoji: string) => void
  onClose: () => void
  align?: 'left' | 'right'
  showQuickBar?: boolean
}

function EmojiPickerPopover({ onSelect, onClose, align = 'left', showQuickBar = true }: EmojiPickerPopoverProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [openUp, setOpenUp] = useState(false)

  useEffect(() => {
    const parent = ref.current?.parentElement
    if (parent) {
      const rect = parent.getBoundingClientRect()
      setOpenUp(rect.bottom + 290 > window.innerHeight && rect.top > 290)
    }
  }, [])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose()
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [onClose])

  return (
    <div
      ref={ref}
      data-emoji-picker-popover="true"
      onMouseDown={(e) => e.stopPropagation()}
      className={`absolute z-50 w-64 overflow-hidden rounded-xl border border-default bg-canvas shadow-2xl ${
        openUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
      } ${align === 'right' ? 'right-0' : 'left-0'}`}
    >
      {showQuickBar ? (
        <div className="flex items-center justify-between gap-0.5 border-b border-default bg-surface/60 px-2 py-1.5">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onSelect(emoji)
                onClose()
              }}
              aria-label={`React with ${emoji}`}
              className="grid size-7 place-items-center rounded-lg text-base transition-transform hover:scale-115 hover:bg-surface"
            >
              {emoji}
            </button>
          ))}
        </div>
      ) : null}

      <EmojiPicker.Root
        onEmojiSelect={({ emoji }) => {
          onSelect(emoji)
          onClose()
        }}
        className="flex h-56 w-full flex-col bg-canvas text-foreground"
      >
        <div className="border-b border-default p-2">
          <EmojiPicker.Search
            placeholder="Search emojis…"
            aria-label="Search emojis"
            className="w-full rounded-lg border border-default bg-surface px-2.5 py-1 text-xs text-foreground placeholder:text-subtle outline-none focus:border-button"
          />
        </div>
        <EmojiPicker.Viewport className="relative flex-1 overflow-y-auto px-1.5 pb-2">
          <EmojiPicker.Loading className="grid h-full place-items-center text-xs text-muted">
            Loading emojis…
          </EmojiPicker.Loading>
          <EmojiPicker.Empty className="grid h-full place-items-center text-xs text-muted">
            No emoji found.
          </EmojiPicker.Empty>
          <EmojiPicker.List
            className="select-none"
            components={{
              CategoryHeader: ({ category, ...props }) => (
                <div
                  {...props}
                  className="sticky top-0 z-10 bg-canvas/95 px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted backdrop-blur-xs"
                >
                  {category.label}
                </div>
              ),
              Row: ({ children, ...props }) => (
                <div {...props} className="flex items-center gap-0.5">
                  {children}
                </div>
              ),
              Emoji: ({ emoji, ...props }) => (
                <button
                  {...props}
                  type="button"
                  className="grid size-7 place-items-center rounded-md text-base transition-colors hover:bg-surface data-[active]:bg-surface"
                >
                  {emoji.emoji}
                </button>
              ),
            }}
          />
        </EmojiPicker.Viewport>
      </EmojiPicker.Root>
    </div>
  )
}

interface CommentReactionBarProps {
  comment: CommentData
  authors: ReadonlyMap<string, string>
  currentUserKey: string
  canReact: boolean
  onToggleReaction: (commentId: string, emoji: string) => void
  compact?: boolean
}

/** Liveblocks-style clickable reaction pills + searchable `+😊` reaction picker. */
export function CommentReactionBar({
  comment,
  authors,
  currentUserKey,
  canReact,
  onToggleReaction,
  compact = false,
}: CommentReactionBarProps) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const reactions = comment.reactions ?? []

  if (reactions.length === 0 && !canReact) return null

  return (
    <div className={`relative flex flex-wrap items-center gap-1 ${compact ? 'pl-8 pt-0.5' : 'pt-1'}`}>
      {reactions.map((reaction) => {
        const reactedByMe = reaction.users.some((u) => u.id === currentUserKey)
        const names = reaction.users
          .map((u) => authors.get(u.id)?.trim() || 'Collaborator')
          .join(', ')
        return (
          <button
            key={reaction.emoji}
            type="button"
            disabled={!canReact}
            onClick={() => onToggleReaction(comment.id, reaction.emoji)}
            title={names ? `${reaction.emoji} ${names}` : reaction.emoji}
            aria-label={`${reaction.emoji} ${reaction.users.length}${reactedByMe ? ' (reacted by you)' : ''}`}
            aria-pressed={reactedByMe}
            data-reaction-pill={reaction.emoji}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
              reactedByMe
                ? 'border-button/50 bg-button/15 text-button'
                : 'border-default bg-surface text-foreground hover:border-button/40'
            } disabled:cursor-default`}
          >
            <span className="leading-none">{reaction.emoji}</span>
            <span className="tabular-nums leading-none">{reaction.users.length}</span>
          </button>
        )
      })}

      {canReact ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => setPickerOpen((open) => !open)}
            title="Add reaction"
            aria-label="Add reaction"
            aria-expanded={pickerOpen}
            data-add-reaction-btn="true"
            className="inline-flex h-6 items-center gap-0.5 rounded-full border border-transparent px-1.5 text-xs text-muted transition-colors hover:border-default hover:bg-surface hover:text-foreground"
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-3.5" aria-hidden="true">
              <circle cx="10" cy="10" r="7.25" />
              <path d="M7.25 11.75c.65 1.15 1.65 1.75 2.75 1.75s2.1-.6 2.75-1.75" strokeLinecap="round" />
              <circle cx="7.5" cy="8.25" r="0.85" fill="currentColor" stroke="none" />
              <circle cx="12.5" cy="8.25" r="0.85" fill="currentColor" stroke="none" />
            </svg>
            <span className="text-[10px] leading-none font-semibold">+</span>
          </button>

          {pickerOpen ? (
            <EmojiPickerPopover
              onSelect={(emoji) => onToggleReaction(comment.id, emoji)}
              onClose={() => setPickerOpen(false)}
              align={compact ? 'right' : 'left'}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

interface ComposerEmojiButtonProps {
  onInsertEmoji: (emoji: string) => void
  align?: 'left' | 'right'
}

/** Emoji insertion button for comment & reply composers. */
export function ComposerEmojiButton({ onInsertEmoji, align = 'left' }: ComposerEmojiButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Insert emoji"
        aria-label="Insert emoji"
        aria-expanded={open}
        data-composer-emoji-btn="true"
        className="grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground"
      >
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-4" aria-hidden="true">
          <circle cx="10" cy="10" r="7.25" />
          <path d="M7.25 11.75c.65 1.15 1.65 1.75 2.75 1.75s2.1-.6 2.75-1.75" strokeLinecap="round" />
          <circle cx="7.5" cy="8.25" r="0.85" fill="currentColor" stroke="none" />
          <circle cx="12.5" cy="8.25" r="0.85" fill="currentColor" stroke="none" />
        </svg>
      </button>

      {open ? (
        <EmojiPickerPopover
          onSelect={onInsertEmoji}
          onClose={() => setOpen(false)}
          align={align}
        />
      ) : null}
    </div>
  )
}
