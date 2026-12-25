'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { ThreadData } from '@liveblocks/client'
import { AppIcon } from '../AppIcon'
import { UserAvatar } from './UserAvatar'
import { useComments } from '@/hooks/use-comments'
import { useMentionSuggestions, type MentionSuggestion } from '@/hooks/use-live-collab'
import { initialsFor } from './liveCollabModel'
import {
  commentMentionUserId,
  extractMentionQuery,
  formatCommentTime,
  insertMention,
  mentionDisplayName,
  mentionMenuOpen,
  threadCommentSegments,
  type RecordedMention,
} from './commentsModel'
import { CommentReactionBar, ComposerEmojiButton } from './CommentEmojiControls'

/** Finds a DOM Range matching `quote` inside a block element for CSS Custom Highlight API. */
function findQuoteRangeInElement(root: HTMLElement, quote: string): Range | null {
  const needle = quote.trim()
  if (!needle) return null
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Array<{ node: Text; start: number; end: number }> = []
  let full = ''
  let current: Node | null
  while ((current = walker.nextNode())) {
    const text = current.textContent ?? ''
    if (!text) continue
    nodes.push({ node: current as Text, start: full.length, end: full.length + text.length })
    full += text
  }
  const idx = full.indexOf(needle)
  if (idx === -1) return null
  const endIdx = idx + needle.length
  const startEntry = nodes.find((n) => idx >= n.start && idx < n.end)
  const endEntry = nodes.find((n) => endIdx > n.start && endIdx <= n.end)
  if (!startEntry || !endEntry) return null
  try {
    const range = document.createRange()
    range.setStart(startEntry.node, idx - startEntry.start)
    range.setEnd(endEntry.node, endIdx - endEntry.start)
    return range
  } catch {
    return null
  }
}

interface MentionTextareaProps {
  noteId: string
  value: string
  onChange: (nextValue: string) => void
  onAddMention: (mention: RecordedMention) => void
  onSubmitShortcut: () => void
  placeholder: string
  ariaLabel: string
  autoFocus?: boolean
  rows?: number
  className?: string
}

/** Compact textarea with live `@mention` autocomplete dropdown for inline margin comments. */
function MentionTextarea({
  noteId,
  value,
  onChange,
  onAddMention,
  onSubmitShortcut,
  placeholder,
  ariaLabel,
  autoFocus,
  rows = 2,
  className,
}: MentionTextareaProps) {
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const caretRef = useRef(0)
  const [token, setToken] = useState<{ query: string; start: number } | null>(null)
  const [dismissedStart, setDismissedStart] = useState<number | null>(null)
  const [highlight, setHighlight] = useState(0)
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [caretRestore, setCaretRestore] = useState<number | null>(null)

  useEffect(() => {
    const next = token && token.query.length > 0 ? token.query : ''
    const t = setTimeout(() => setDebouncedQuery(next), next === '' ? 0 : 180)
    return () => clearTimeout(t)
  }, [token])

  useEffect(() => {
    if (caretRestore == null) return
    const area = areaRef.current
    area?.focus()
    area?.setSelectionRange(caretRestore, caretRestore)
    setCaretRestore(null)
  }, [caretRestore])

  const suggestions = useMentionSuggestions(noteId, debouncedQuery, token != null && token.start !== dismissedStart)
  const open = mentionMenuOpen(token, dismissedStart, suggestions.suggestions.length, suggestions.loading)
  const activeIndex = highlight < suggestions.suggestions.length ? highlight : 0

  const choose = useCallback(
    (suggestion: MentionSuggestion) => {
      if (!token) return
      const inserted = insertMention(value, caretRef.current, token.start, suggestion.name)
      onChange(inserted.text)
      onAddMention({ name: suggestion.name, userId: commentMentionUserId(suggestion.id) })
      setCaretRestore(inserted.cursor)
      setHighlight(0)
      setToken(null)
    },
    [token, value, onChange, onAddMention],
  )

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      onSubmitShortcut()
      return
    }
    if (!open) return
    const items = suggestions.suggestions
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (items.length === 0) return
      e.preventDefault()
      setHighlight((cur) => (cur + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length)
      return
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      const pick = items[activeIndex]
      if (!pick) return
      e.preventDefault()
      choose(pick)
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setDismissedStart(token?.start ?? null)
    }
  }

  return (
    <div className="relative">
      <textarea
        ref={areaRef}
        autoFocus={autoFocus}
        rows={rows}
        value={value}
        onChange={(e) => {
          caretRef.current = e.target.selectionStart
          onChange(e.target.value)
          setToken(extractMentionQuery(e.target.value, e.target.selectionStart))
          setDismissedStart(null)
          setHighlight(0)
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={className}
      />
      {open ? (
        <div
          role="listbox"
          aria-label="Mention collaborator"
          data-mention-menu="true"
          className="absolute inset-x-0 top-full z-50 mt-1 max-h-44 overflow-y-auto rounded-xl border border-default bg-canvas py-1 shadow-xl"
        >
          {suggestions.loading && suggestions.suggestions.length === 0 ? (
            <p className="px-3 py-2 text-xs text-muted">Searching…</p>
          ) : (
            suggestions.suggestions.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                onMouseDown={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  choose(item)
                }}
                className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs transition-colors ${
                  idx === activeIndex ? 'bg-surface text-foreground' : 'text-foreground hover:bg-surface/70'
                }`}
              >
                <UserAvatar seed={item.id.replace(/^user:/, '') || item.name} name={item.name} sizeClassName="size-6" />
                <span className="truncate font-medium">{item.name}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}

export interface PendingCommentAnchor {
  blockId: string
  quote?: string
}

interface PositionedPin {
  blockId: string
  top: number
  threads: ThreadData[]
}

/** Teardrop / rounded-pointer pin pointing left toward the commented block. */
function CommentPinIcon({ count, active, subtle }: { count?: number; active?: boolean; subtle?: boolean }) {
  return (
    <span
      className={`relative grid size-8 place-items-center rounded-full rounded-bl-[4px] border transition-all duration-150 ${
        active
          ? 'scale-105 border-button bg-button text-inverse shadow-md'
          : subtle
            ? 'border-default bg-canvas/90 text-muted opacity-75 shadow-sm hover:border-button/60 hover:text-foreground hover:opacity-100'
            : 'border-default bg-canvas text-foreground shadow-sm hover:scale-105 hover:border-button hover:text-button'
      }`}
    >
      <AppIcon name="comment" className="size-3.5" />
      {count && count > 1 ? (
        <span className="absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full bg-button px-1 text-[10px] font-bold leading-4 text-inverse ring-2 ring-canvas">
          {count}
        </span>
      ) : null}
    </span>
  )
}

interface NoteMarginCommentsProps {
  noteId: string
  containerRef: React.RefObject<HTMLDivElement | null>
  pendingAnchor: PendingCommentAnchor | null
  onRequestComment: (anchor: PendingCommentAnchor) => void
  onClearPending: () => void
}

/**
 * Google-Docs-style margin comment pins & floating popovers anchored to any
 * `[data-node-id]` block in the note (paragraphs, LaTeX math, figures, tables, code).
 */
export function NoteMarginComments({
  noteId,
  containerRef,
  pendingAnchor,
  onRequestComment,
  onClearPending,
}: NoteMarginCommentsProps) {
  const { threads, authors, canComment, currentUserKey, post, setResolved, toggleReaction, posting, resolvingId, watch } = useComments()
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null)
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null)
  const [hoveredPinBlockId, setHoveredPinBlockId] = useState<string | null>(null)
  const [pinPositions, setPinPositions] = useState<Record<string, number>>({})
  const [newDraft, setNewDraft] = useState('')
  const [newMentions, setNewMentions] = useState<RecordedMention[]>([])
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({})
  const [replyMentions, setReplyMentions] = useState<Record<string, RecordedMention[]>>({})
  const popoverRef = useRef<HTMLDivElement>(null)

  // Keep threads loaded while viewing a shared note so margin pins appear immediately
  useEffect(() => watch(), [watch])

  // Group open (unresolved) anchored threads by their `metadata.blockId`
  const threadsByBlock = useMemo(() => {
    const map = new Map<string, ThreadData[]>()
    for (const t of threads ?? []) {
      if (t.resolved) continue
      const blockId = typeof t.metadata?.blockId === 'string' ? t.metadata.blockId : null
      if (!blockId) continue
      const list = map.get(blockId) ?? []
      list.push(t)
      map.set(blockId, list)
    }
    return map
  }, [threads])

  // Measure vertical offsets of every commented, hovered, or pending `[data-node-id]` block
  const measure = useCallback(() => {
    const container = containerRef.current
    if (!container) return
    const containerRect = container.getBoundingClientRect()
    const needed = new Set<string>(threadsByBlock.keys())
    if (hoveredBlockId) needed.add(hoveredBlockId)
    if (pendingAnchor?.blockId) needed.add(pendingAnchor.blockId)
    if (activeBlockId) needed.add(activeBlockId)

    const next: Record<string, number> = {}
    for (const blockId of needed) {
      const el = container.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(blockId)}"]`)
      if (!el) continue
      const rect = el.getBoundingClientRect()
      next[blockId] = Math.max(0, rect.top - containerRect.top)
    }
    setPinPositions((prev) => {
      const prevKeys = Object.keys(prev)
      const nextKeys = Object.keys(next)
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every((k) => Math.abs((prev[k] ?? -999) - (next[k] ?? -999)) < 0.5)
      ) {
        return prev
      }
      return next
    })
  }, [containerRef, threadsByBlock, hoveredBlockId, pendingAnchor?.blockId, activeBlockId])

  useEffect(() => {
    measure()
    const container = containerRef.current
    if (!container) return
    let rafId: number | null = null
    const scheduleMeasure = () => {
      if (rafId != null) return
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        measure()
      })
    }
    const ro = new ResizeObserver(scheduleMeasure)
    ro.observe(container)
    const mo = new MutationObserver((mutations) => {
      const hasEditorMutation = mutations.some((m) => {
        const el = m.target instanceof HTMLElement ? m.target : m.target.parentElement
        return !el?.closest('[data-margin-comments]')
      })
      if (hasEditorMutation) scheduleMeasure()
    })
    mo.observe(container, { childList: true, subtree: true })
    window.addEventListener('resize', scheduleMeasure)
    return () => {
      if (rafId != null) window.cancelAnimationFrame(rafId)
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', scheduleMeasure)
    }
  }, [measure, containerRef])

  // Track hovered block (works for paragraphs, LaTeX blocks, interactive figures, tables, code!)
  useEffect(() => {
    const container = containerRef.current
    if (!container || !canComment) return
    const onMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      // Ignore pointer moves over the margin pins/popover itself
      if (target.closest('[data-margin-comments]')) return
      const block = target.closest<HTMLElement>('[data-node-id]')
      const id = block?.getAttribute('data-node-id') ?? null
      setHoveredBlockId((prev) => (prev === id ? prev : id))
    }
    const onLeave = () => setHoveredBlockId(null)
    container.addEventListener('mousemove', onMove, { passive: true })
    container.addEventListener('mouseleave', onLeave)
    return () => {
      container.removeEventListener('mousemove', onMove)
      container.removeEventListener('mouseleave', onLeave)
    }
  }, [containerRef, canComment])

  // Apply persistent comment highlights (exact quoted text via CSS Custom Highlight API + block markers)
  // and stronger active/hover highlight when clicking or hovering a comment pin.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const highlightedId = pendingAnchor?.blockId ?? activeBlockId ?? hoveredPinBlockId

    // Clear previous DOM markers
    container.querySelectorAll<HTMLElement>('[data-has-comment]').forEach((el) => el.removeAttribute('data-has-comment'))
    container.querySelectorAll<HTMLElement>('[data-comment-highlight]').forEach((el) => el.removeAttribute('data-comment-highlight'))

    const passiveRanges: Range[] = []
    const activeRanges: Range[] = []

    for (const [blockId, blockThreads] of threadsByBlock.entries()) {
      const target = container.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(blockId)}"]`)
      if (!target) continue
      const isFocused = blockId === highlightedId
      let matchedQuote = false
      for (const t of blockThreads) {
        const q = typeof t.metadata?.quote === 'string' ? t.metadata.quote : null
        if (q) {
          const range = findQuoteRangeInElement(target, q)
          if (range) {
            matchedQuote = true
            if (isFocused) activeRanges.push(range)
            else passiveRanges.push(range)
          }
        }
      }
      if (!matchedQuote) {
        target.setAttribute('data-has-comment', 'true')
      }
    }

    // Highlight pending new comment quote too
    if (pendingAnchor?.blockId && pendingAnchor.quote) {
      const target = container.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(pendingAnchor.blockId)}"]`)
      if (target) {
        const range = findQuoteRangeInElement(target, pendingAnchor.quote)
        if (range) activeRanges.push(range)
      }
    }

    if (highlightedId) {
      const target = container.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(highlightedId)}"]`)
      if (target) {
        target.setAttribute('data-comment-highlight', activeBlockId || pendingAnchor ? 'active' : 'hover')
      }
    }

    // Apply native CSS Custom Highlights (zero Yjs/ProseMirror mutation!)
    const cssHighlights = typeof CSS !== 'undefined' ? (CSS as unknown as { highlights?: Map<string, unknown> }).highlights : undefined
    const HighlightCtor = typeof window !== 'undefined' ? (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight : undefined
    if (cssHighlights && HighlightCtor) {
      if (passiveRanges.length > 0) cssHighlights.set('incantly-comment', new HighlightCtor(...passiveRanges))
      else cssHighlights.delete('incantly-comment')
      if (activeRanges.length > 0) cssHighlights.set('incantly-comment-active', new HighlightCtor(...activeRanges))
      else cssHighlights.delete('incantly-comment-active')
    }

    return () => {
      container.querySelectorAll<HTMLElement>('[data-has-comment]').forEach((el) => el.removeAttribute('data-has-comment'))
      container.querySelectorAll<HTMLElement>('[data-comment-highlight]').forEach((el) => el.removeAttribute('data-comment-highlight'))
      cssHighlights?.delete('incantly-comment')
      cssHighlights?.delete('incantly-comment-active')
    }
  }, [containerRef, threadsByBlock, pendingAnchor, activeBlockId, hoveredPinBlockId])

  // Close floating popover on Escape or outside click
  useEffect(() => {
    if (!activeBlockId && !pendingAnchor) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveBlockId(null)
        onClearPending()
      }
    }
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target || !target.isConnected) return
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        if (!target.closest('[data-margin-pin], .incantly-document-bubble-toolbar, [data-mention-menu], [data-emoji-picker-popover]')) {
          setActiveBlockId(null)
          onClearPending()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [activeBlockId, pendingAnchor, onClearPending])

  // Build collision-free vertical positions for margin pins
  const pins = useMemo<PositionedPin[]>(() => {
    const raw: PositionedPin[] = []
    for (const [blockId, list] of threadsByBlock.entries()) {
      const top = pinPositions[blockId]
      if (top === undefined) continue
      raw.push({ blockId, top, threads: list })
    }
    raw.sort((a, b) => a.top - b.top)
    let lastBottom = -100
    return raw.map((pin) => {
      const adjusted = Math.max(pin.top, lastBottom + 6)
      lastBottom = adjusted + 34
      return { ...pin, top: adjusted }
    })
  }, [threadsByBlock, pinPositions])

  const submitNewComment = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!pendingAnchor || !newDraft.trim()) return
    const anchor: Record<string, string | number | boolean> = { blockId: pendingAnchor.blockId }
    if (pendingAnchor.quote) anchor.quote = pendingAnchor.quote.slice(0, 160)
    const ok = await post(null, newDraft.trim(), newMentions, anchor)
    if (ok) {
      const targetBlock = pendingAnchor.blockId
      setNewDraft('')
      setNewMentions([])
      onClearPending()
      setActiveBlockId(targetBlock)
    }
  }

  const submitReply = async (threadId: string, e?: React.FormEvent) => {
    e?.preventDefault()
    const text = (replyDrafts[threadId] ?? '').trim()
    if (!text) return
    const ok = await post(threadId, text, replyMentions[threadId] ?? [])
    if (ok) {
      setReplyDrafts((prev) => ({ ...prev, [threadId]: '' }))
      setReplyMentions((prev) => ({ ...prev, [threadId]: [] }))
    }
  }

  const openThreads = activeBlockId ? threadsByBlock.get(activeBlockId) ?? [] : []
  const popoverBlockId = pendingAnchor?.blockId ?? activeBlockId
  const popoverTop = popoverBlockId ? (pinPositions[popoverBlockId] ?? 0) : 0

  return (
    <div
      data-margin-comments="true"
      className="pointer-events-none absolute inset-y-0 right-2 z-20 w-10 sm:right-4"
      aria-label="Inline note comments"
    >
      {/* Subtle hover-to-comment pin on any uncommented block (paragraphs, LaTeX, figures, tables) */}
      {canComment && hoveredBlockId && !threadsByBlock.has(hoveredBlockId) && pinPositions[hoveredBlockId] !== undefined && !pendingAnchor ? (
        <button
          type="button"
          data-margin-pin="true"
          style={{ top: pinPositions[hoveredBlockId] }}
          onClick={() => {
            const el = containerRef.current?.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(hoveredBlockId)}"]`)
            const figLabel = el?.matches('[data-incantly-figure]')
              ? (el.querySelector('figcaption')?.textContent?.trim() || 'Interactive figure')
              : undefined
            onRequestComment({ blockId: hoveredBlockId, ...(figLabel ? { quote: figLabel } : {}) })
          }}
          title="Comment on this block"
          aria-label="Comment on this block"
          className="pointer-events-auto absolute right-0 transition-opacity"
        >
          <CommentPinIcon subtle />
        </button>
      ) : null}

      {/* Active anchored thread pins */}
      {pins.map((pin) => {
        const totalMessages = pin.threads.reduce((sum, t) => sum + t.comments.length, 0)
        const isActive = activeBlockId === pin.blockId
        return (
          <button
            key={pin.blockId}
            type="button"
            data-margin-pin="true"
            style={{ top: pin.top }}
            onMouseEnter={() => setHoveredPinBlockId(pin.blockId)}
            onMouseLeave={() => setHoveredPinBlockId((cur) => (cur === pin.blockId ? null : cur))}
            onClick={() => {
              onClearPending()
              const nextActive = activeBlockId === pin.blockId ? null : pin.blockId
              setActiveBlockId(nextActive)
              if (nextActive) {
                const target = containerRef.current?.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(nextActive)}"]`)
                target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
              }
            }}
            title={`${totalMessages} comment${totalMessages === 1 ? '' : 's'}`}
            aria-label={`View ${totalMessages} comment${totalMessages === 1 ? '' : 's'} on this block`}
            className="pointer-events-auto absolute right-0"
          >
            <CommentPinIcon count={totalMessages} active={isActive} />
          </button>
        )
      })}

      {/* Floating New Comment Composer Popover */}
      {pendingAnchor ? (
        <div
          ref={popoverRef}
          style={{ top: Math.max(0, popoverTop) }}
          className="pointer-events-auto absolute right-11 z-40 w-80 max-w-[calc(100vw-3rem)] rounded-2xl border border-default bg-canvas p-3.5 shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">New comment</span>
            <button
              type="button"
              onClick={onClearPending}
              aria-label="Close comment composer"
              className="grid size-6 place-items-center rounded-md text-muted hover:bg-surface hover:text-foreground"
            >
              <AppIcon name="close" className="size-3.5" />
            </button>
          </div>
          {pendingAnchor.quote ? (
            <p className="mb-2 line-clamp-2 border-l-2 border-button/60 pl-2 text-xs italic text-muted">
              “{pendingAnchor.quote}”
            </p>
          ) : null}
          <form onSubmit={(e) => void submitNewComment(e)} className="space-y-2">
            <MentionTextarea
              noteId={noteId}
              autoFocus
              rows={2}
              value={newDraft}
              onChange={setNewDraft}
              onAddMention={(m) => setNewMentions((prev) => [...prev, m])}
              onSubmitShortcut={() => void submitNewComment()}
              placeholder="Write a comment… Type @ to mention"
              ariaLabel="Write a comment"
              className="w-full resize-none rounded-xl border border-default bg-surface px-3 py-2 text-sm text-foreground placeholder:text-subtle outline-none focus:border-button"
            />
            <div className="flex items-center justify-between gap-1.5">
              <ComposerEmojiButton onInsertEmoji={(emoji) => setNewDraft((prev) => `${prev}${emoji}`)} align="left" />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onClearPending}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-surface hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newDraft.trim() || Boolean(posting)}
                  className="rounded-lg bg-button px-3 py-1.5 text-xs font-semibold text-inverse transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {posting ? 'Posting…' : 'Comment'}
                </button>
              </div>
            </div>
          </form>
        </div>
      ) : null}

      {/* Floating Thread Popover (view + inline reply + resolve) */}
      {!pendingAnchor && activeBlockId && openThreads.length > 0 ? (
        <div
          ref={popoverRef}
          style={{ top: Math.max(0, popoverTop) }}
          className="pointer-events-auto absolute right-11 z-40 w-80 max-w-[calc(100vw-3rem)] rounded-2xl border border-default bg-canvas p-3.5 shadow-2xl"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              {openThreads.length === 1 ? 'Comment thread' : `${openThreads.length} threads`}
            </span>
            <button
              type="button"
              onClick={() => setActiveBlockId(null)}
              aria-label="Close comment thread"
              className="grid size-6 place-items-center rounded-md text-muted hover:bg-surface hover:text-foreground"
            >
              <AppIcon name="close" className="size-3.5" />
            </button>
          </div>

          <div className="space-y-4">
            {openThreads.map((thread) => {
              const quote = typeof thread.metadata?.quote === 'string' ? thread.metadata.quote : null
              const replyText = replyDrafts[thread.id] ?? ''
              return (
                <div key={thread.id} className="space-y-2.5 border-t border-default pt-2.5 first:border-t-0 first:pt-0">
                  {quote ? (
                    <p className="line-clamp-2 border-l-2 border-button/60 pl-2 text-xs italic text-muted">
                      “{quote}”
                    </p>
                  ) : null}

                  <div className="space-y-2.5">
                    {thread.comments.map((comment) => {
                      const name = authors.get(comment.userId)?.trim() || 'Collaborator'
                      const paragraphs = 'deletedAt' in comment ? [] : threadCommentSegments(comment.body)
                      return (
                        <div key={comment.id} className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="grid size-6 shrink-0 place-items-center rounded-full bg-button text-[10px] font-semibold text-inverse"
                            >
                              {initialsFor(name)}
                            </span>
                            <span className="truncate text-xs font-semibold text-foreground">{name}</span>
                            <span className="shrink-0 text-[11px] text-subtle">{formatCommentTime(comment.createdAt)}</span>
                          </div>
                          <div className="pl-8 text-xs leading-5 text-foreground">
                            {paragraphs.map((segs, idx) => (
                              <p key={idx} className="break-words">
                                {segs.map((seg, at) =>
                                  seg.type === 'mention'
                                    ? <span key={at} className="rounded bg-button/15 px-1 py-0.5 font-semibold text-button">{mentionDisplayName(authors, seg.userId)}</span>
                                    : <span key={at}>{seg.type === 'link' ? (seg.text ?? seg.url) : seg.text}</span>,
                                )}
                              </p>
                            ))}
                          </div>
                          {!('deletedAt' in comment) ? (
                            <CommentReactionBar
                              comment={comment}
                              authors={authors}
                              currentUserKey={currentUserKey}
                              canReact={canComment}
                              onToggleReaction={(id, emoji) => void toggleReaction(id, emoji)}
                              compact
                            />
                          ) : null}
                        </div>
                      )
                    })}
                  </div>

                  {canComment ? (
                    <form onSubmit={(e) => void submitReply(thread.id, e)} className="space-y-1.5 pt-1">
                      <MentionTextarea
                        noteId={noteId}
                        rows={2}
                        value={replyText}
                        onChange={(val) => setReplyDrafts((prev) => ({ ...prev, [thread.id]: val }))}
                        onAddMention={(m) =>
                          setReplyMentions((prev) => ({ ...prev, [thread.id]: [...(prev[thread.id] ?? []), m] }))
                        }
                        onSubmitShortcut={() => void submitReply(thread.id)}
                        placeholder="Reply… Type @ to mention"
                        ariaLabel="Reply to thread"
                        className="w-full resize-none rounded-xl border border-default bg-surface px-2.5 py-1.5 text-xs text-foreground placeholder:text-subtle outline-none focus:border-button"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <ComposerEmojiButton
                            onInsertEmoji={(emoji) =>
                              setReplyDrafts((prev) => ({ ...prev, [thread.id]: `${prev[thread.id] ?? ''}${emoji}` }))
                            }
                            align="left"
                          />
                          <button
                            type="button"
                            disabled={resolvingId === thread.id}
                            onClick={() => void setResolved(thread.id, true)}
                            className="text-[11px] font-medium text-muted hover:text-foreground disabled:opacity-50"
                          >
                            {resolvingId === thread.id ? 'Resolving…' : 'Resolve'}
                          </button>
                        </div>
                        <button
                          type="submit"
                          disabled={!replyText.trim() || Boolean(posting)}
                          className="rounded-lg bg-button px-2.5 py-1 text-xs font-semibold text-inverse transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          Reply
                        </button>
                      </div>
                    </form>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}
