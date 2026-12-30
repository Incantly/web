'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { aiApi, streamJobEvents, type AiJob, type AnswerCitation } from '@/lib/api/ai'
import { noteProposalsKey } from '@/hooks/use-note-suggestions'
import { apiErrorMessage } from '@/lib/api/errors'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import {
  noteChatApi,
  type NoteChatAccess,
  type NoteChatQueueItem,
  type NoteChatSender,
  type NoteChatThread,
  type NoteChatTurn,
} from '@/lib/api/noteChat'
import { mergeChatSelections, useAssistant, type ChatSelection } from '@/hooks/use-assistant'
import { formatPastedFilesNote, usePastedTextAttachments } from '@/hooks/use-pasted-text-attachments'
import { useCurrentUser } from '../SessionGate'
import { AppIcon } from '../AppIcon'
import { AssistantSidebarMascot } from '../workspace/AssistantMascotButton'
import { clearAttachedFigures, getAttachedFigures, overlayModeFromTool, rememberAttachedFigures } from './figurePromptMode'
import type { NoteRecord, SpaceRecord } from '../workspace/model'
import {
  MAX_PROMPT,
  MIN_PROMPT,
  chatModes,
  eventLabel,
  mentionChip,
  mentionMenu,
  mentionRequest,
  resolveMode,
  segmentAnswer,
  type ScopeKind,
  type WebMention,
} from './aiModel'
import { deriveThreadTitle, type ChatThreadMeta } from './chatThreads'
import { PromptInput, type PromptAction } from './PromptInput'
import { AttachmentStack } from './AttachmentStack'
import { PastedTextChips } from './PastedTextChips'
import { AnswerText, ScopeMenu, WebOffToggle, scopeChoices } from './AssistantPanel'
import { StudyMentionPopup, type StudyMentionKind } from './StudyMentionPopup'
import { formatBlockAttachmentsPrompt, parseBlockAttachmentsPrompt } from './blockAttachmentPreview'
import { StreamingResponse } from './StreamingResponse'
import { canSendWithChip, studyChipLabel, studyChips, studyToolText, type StudyTool } from './studyCardModel'
import { AssistantReplyMascot, ThinkingStatus } from './ThinkingStates'

type TypingPeer = {
  userId: string
  name: string
  color: string
  expiresAt: number
}

const TEAM_PROMPTS: ReadonlyArray<{ text: string; icon: 'sparkles' | 'edit' | 'card'; badgeClass: string }> = [
  { text: 'Summarize this note for our team', icon: 'sparkles', badgeClass: 'bg-[#2B62D9]/12 text-[#2B62D9]' },
  { text: 'Find gaps or open questions to discuss', icon: 'edit', badgeClass: 'bg-[#F59E0B]/14 text-[#D97706]' },
  { text: 'Quiz our team on this note', icon: 'card', badgeClass: 'bg-[#10B981]/14 text-[#059669]' },
]

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase()
}

function SenderAvatar({ sender, size = 'sm' }: { sender: NoteChatSender | null; size?: 'xs' | 'sm' }) {
  const name = sender?.name || 'Collaborator'
  const cls = size === 'xs' ? 'size-6 text-[0.62rem]' : 'size-7 text-[0.7rem]'
  return (
    <span
      title={name}
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-accent font-semibold text-inverse ${cls}`}
    >
      {initialsOf(name)}
    </span>
  )
}

function GlowingProfileIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 19c0-3 2.7-5 6-5s6 2 6 5" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M17 14c2.2 0 4 1.3 4 3.5" />
    </svg>
  )
}

/** Compact avatar + animated thought/typing cloud (never reveals what the peer is drafting). */
function TypingPeerAvatar({ peer }: { peer: TypingPeer }) {
  return (
    <div
      data-shared-chat-typing-peer={peer.userId}
      className="group/typer relative inline-flex items-end"
    >
      <span
        tabIndex={0}
        aria-label={`${peer.name} is typing`}
        className="relative grid size-7 place-items-center rounded-full bg-accent text-[0.65rem] font-semibold text-inverse ring-2 ring-canvas"
      >
        {initialsOf(peer.name)}
        {/* Small thought / typing cloud perched at top-right of avatar */}
        <span
          aria-hidden="true"
          className="absolute -right-2 -top-2.5 flex items-center gap-[2px] rounded-full border border-default bg-canvas px-1.5 py-[3px] shadow-xs"
        >
          <span className="size-1 animate-bounce rounded-full bg-muted" style={{ animationDelay: '0ms' }} />
          <span className="size-1 animate-bounce rounded-full bg-muted" style={{ animationDelay: '120ms' }} />
          <span className="size-1 animate-bounce rounded-full bg-muted" style={{ animationDelay: '240ms' }} />
        </span>
      </span>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-default bg-canvas px-2 py-1 text-[0.7rem] font-medium text-foreground opacity-0 shadow-md transition-opacity duration-150 group-hover/typer:opacity-100 group-focus-within/typer:opacity-100"
      >
        {peer.name} is typing…
      </span>
    </div>
  )
}

/** Queued message avatar inside the expanding input-bar box: gentle zoom-in/zoom-out pulse + prompt tooltip on hover. */
function QueuedItemAvatar({
  item,
  position,
  canCancel,
  onCancel,
}: {
  item: NoteChatQueueItem
  position: number
  canCancel: boolean
  onCancel: () => void
}) {
  const name = item.sender?.name || 'Collaborator'
  return (
    <div
      data-shared-chat-queued-item={item.id}
      className="group/queued relative inline-flex items-center"
    >
      <span
        tabIndex={0}
        aria-label={`Queued #${position} by ${name}: ${item.prompt}`}
        className="relative grid size-7 place-items-center rounded-full bg-[#2B62D9] text-[0.65rem] font-semibold text-white ring-2 ring-[#2B62D9]/35 animate-[queue-breathe_1.8s_ease-in-out_infinite] motion-reduce:animate-none"
      >
        {initialsOf(name)}
        <span
          aria-hidden="true"
          className="absolute -bottom-1 -right-1 grid size-3.5 place-items-center rounded-full bg-canvas text-[0.55rem] font-bold text-foreground ring-1 ring-default"
        >
          {position}
        </span>
      </span>
      <div
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-56 -translate-x-1/2 rounded-xl border border-default bg-canvas p-2.5 text-left text-xs opacity-0 shadow-lg transition-opacity duration-150 group-hover/queued:pointer-events-auto group-hover/queued:opacity-100 group-focus-within/queued:pointer-events-auto group-focus-within/queued:opacity-100"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-semibold text-foreground">
            #{position} · {name}
          </span>
          {canCancel ? (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Remove from queue"
              className="shrink-0 rounded px-1 text-[0.68rem] font-medium text-danger hover:bg-danger-surface"
            >
              Cancel
            </button>
          ) : null}
        </div>
        <p className="mt-1 line-clamp-3 break-words text-[0.72rem] leading-4 text-muted">
          “{item.prompt}”
        </p>
      </div>
    </div>
  )
}

function extractAnswer(result: unknown): { answer: string; citations: AnswerCitation[] } {
  if (!result || typeof result !== 'object') return { answer: '', citations: [] }
  const r = result as { answer?: unknown; citations?: unknown }
  return {
    answer: typeof r.answer === 'string' ? r.answer : '',
    citations: Array.isArray(r.citations) ? (r.citations as AnswerCitation[]) : [],
  }
}

export function SharedNoteChat({
  noteId,
  space,
  access,
  initialThreadId,
  privateThreads,
  onSelectPrivateThread,
  onNewPrivateChat,
  onAccessChange,
  onRevoked,
  onCloseSidebar,
}: {
  noteId: string
  space?: SpaceRecord
  access: NoteChatAccess
  /** Pass null to open a fresh unsent shared chat composer; undefined selects the latest shared thread if any. */
  initialThreadId?: string | null
  privateThreads: ChatThreadMeta[]
  onSelectPrivateThread: (threadId: string) => void
  onNewPrivateChat: () => void
  onAccessChange?: (next: NoteChatAccess) => void
  onRevoked: () => void
  onCloseSidebar: () => void
}) {
  const user = useCurrentUser()
  const queryClient = useQueryClient()
  const refreshProposals = useCallback(() => {
    void queryClient.refetchQueries({ queryKey: noteProposalsKey(user.id, noteId), type: 'active' })
  }, [queryClient, user.id, noteId])
  const {
    blockAttachments,
    removeBlockAttachment,
    clearBlockAttachment,
    selections,
    removeSelection,
    clearSelection,
  } = useAssistant()
  const [threads, setThreads] = useState<NoteChatThread[]>([])
  // null means composing a brand-new shared chat (not persisted in DB until the first message is sent)
  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    initialThreadId === undefined ? null : initialThreadId,
  )
  const [turns, setTurns] = useState<NoteChatTurn[]>([])
  const [queue, setQueue] = useState<NoteChatQueueItem[]>([])
  const [liveProgress, setLiveProgress] = useState<Record<string, string>>({})
  const [typingPeers, setTypingPeers] = useState<Record<string, TypingPeer>>({})
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [studyTool, setStudyTool] = useState<StudyTool | null>(null)
  const [mentionConfirm, setMentionConfirm] = useState<StudyMentionKind | null>(null)
  const [pickedScope, setPickedScope] = useState<ScopeKind | null>(null)
  const [pickedMode, setPickedMode] = useState<string | null>(null)
  const [webPick, setWebPick] = useState<WebMention | null>(null)
  const [splitBusy, setSplitBusy] = useState(false)

  const choices = useMemo(
    () =>
      scopeChoices({
        note: { id: noteId, title: '', spaceId: space?.id ?? null } as NoteRecord,
        space: space?.status === 'ACTIVE' ? space : undefined,
      }),
    [noteId, space],
  )
  const scope =
    ((selections.length > 0 || blockAttachments.length > 0) ? choices.find((c) => c.kind === 'NOTE') : undefined) ??
    choices.find((c) => c.kind === pickedScope) ??
    choices.find((c) => c.kind === 'NOTE') ??
    choices[0] ??
    null
  const modes = chatModes(scope?.kind)
  const mode = resolveMode(scope?.kind, pickedMode)
  const chip = mode === modes[0] ? null : mode
  const menu: PromptAction[] = modes.map((item) => ({
    value: item.key,
    label: item.label,
    description: item.description,
    icon: item.icon,
  }))
  const webChip = webPick ? mentionChip(webPick) : null
  const [infoOpen, setInfoOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [plusMenuOpen, setPlusMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const plusRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastTypingEmitRef = useRef(0)
  const typingStopTimer = useRef<number | undefined>(undefined)
  const promptId = useId()

  const activeThread = useMemo(
    () => (activeThreadId ? threads.find((t) => t.id === activeThreadId) ?? null : null),
    [threads, activeThreadId],
  )

  const loadThreads = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await noteChatApi.listThreads(noteId)
      const shared = res.threads.filter((t) => t.visibility === 'SHARED')
      setThreads(shared)
      if (initialThreadId === null) {
        setActiveThreadId(null)
        setTurns([])
      } else if (initialThreadId && shared.some((t) => t.id === initialThreadId)) {
        setActiveThreadId(initialThreadId)
      } else if (shared.length > 0) {
        setActiveThreadId((prev) => (prev && shared.some((t) => t.id === prev) ? prev : shared[0]!.id))
      } else {
        // Stay on an unsent composer — zero empty threads created in DB!
        setActiveThreadId(null)
        setTurns([])
      }
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [noteId, initialThreadId])

  useEffect(() => {
    void loadThreads()
  }, [loadThreads])

  useEffect(() => {
    if (!activeThreadId) {
      setTurns([])
      setQueue([])
      return
    }
    let cancelled = false
    void noteChatApi
      .listMessages(noteId, activeThreadId)
      .then((res) => {
        if (!cancelled) {
          setTurns(res.turns)
          setQueue(res.queue ?? [])
        }
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [noteId, activeThreadId])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [turns.length])

  // Expire stale typing indicators
  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = Date.now()
      setTypingPeers((prev) => {
        let changed = false
        const next: Record<string, TypingPeer> = {}
        for (const [k, v] of Object.entries(prev)) {
          if (v.expiresAt > now) next[k] = v
          else changed = true
        }
        return changed ? next : prev
      })
    }, 1000)
    return () => window.clearInterval(interval)
  }, [])

  // Subscribe to real-time Cloudflare NoteRoom chat.* events
  useEffect(() => {
    const onCollabChat = (event: CustomEvent<{ noteId: string; event: { kind: string; payload: Record<string, unknown> } }>) => {
      const detail = event.detail
      if (!detail || detail.noteId !== noteId) return
      const { kind, payload } = detail.event

      if (kind === 'chat.access.revoked' && payload.userId === user.id) {
        setThreads([])
        setTurns([])
        setTypingPeers({})
        onRevoked()
        return
      }

      if (kind === 'chat.typing') {
        const fromUserId = typeof payload.fromUserId === 'string' ? payload.fromUserId : ''
        if (!fromUserId || fromUserId === user.id) return
        const threadId = typeof payload.threadId === 'string' ? payload.threadId : ''
        if (activeThreadId && threadId && threadId !== activeThreadId && threadId !== 'draft') return
        const isTyping = payload.typing === true
        setTypingPeers((prev) => {
          const next = { ...prev }
          if (!isTyping) {
            delete next[fromUserId]
          } else {
            next[fromUserId] = {
              userId: fromUserId,
              name: typeof payload.name === 'string' ? payload.name : 'Collaborator',
              color: typeof payload.color === 'string' ? payload.color : '#2B62D9',
              expiresAt: Date.now() + 3800,
            }
          }
          return next
        })
        return
      }

      if (kind === 'chat.thread.created' && payload.thread) {
        const created = payload.thread as NoteChatThread
        setThreads((prev) => (prev.some((t) => t.id === created.id) ? prev : [created, ...prev]))
        // If we were sitting on an empty draft, jump into the newly created shared thread
        setActiveThreadId((prev) => prev ?? created.id)
        return
      }

      if (kind === 'chat.turn.started' && payload.turn) {
        const incoming = payload.turn as NoteChatTurn
        const title = typeof payload.title === 'string' ? payload.title : undefined
        if (title) {
          setThreads((prev) => prev.map((t) => (t.id === incoming.threadId ? { ...t, title } : t)))
        }
        if (activeThreadId && incoming.threadId !== activeThreadId) return
        if (!activeThreadId) setActiveThreadId(incoming.threadId)
        setTurns((prev) => (prev.some((t) => t.jobId === incoming.jobId) ? prev : [...prev, incoming]))
        if (incoming.sender?.id) {
          setTypingPeers((prev) => {
            const next = { ...prev }
            delete next[incoming.sender!.id]
            return next
          })
        }
        return
      }

      if (kind === 'chat.stream.delta') {
        const jobId = typeof payload.jobId === 'string' ? payload.jobId : ''
        const progress = typeof payload.progress === 'string' ? payload.progress : ''
        if (jobId && progress) {
          setLiveProgress((prev) => ({ ...prev, [jobId]: progress }))
        }
        return
      }

      if (kind === 'chat.queue.updated') {
        const threadId = typeof payload.threadId === 'string' ? payload.threadId : ''
        if (activeThreadId && threadId !== activeThreadId) return
        if (Array.isArray(payload.queue)) {
          setQueue(payload.queue as NoteChatQueueItem[])
        }
        return
      }

      if (kind === 'chat.turn.canceled') {
        const jobId = typeof payload.jobId === 'string' ? payload.jobId : ''
        if (Array.isArray(payload.queue)) setQueue(payload.queue as NoteChatQueueItem[])
        if (jobId) {
          setTurns((prev) =>
            prev.map((t) => (t.jobId === jobId ? { ...t, status: 'CANCELED' } : t)),
          )
        }
        const nextSender = typeof payload.nextQueuedSenderUserId === 'string' ? payload.nextQueuedSenderUserId : null
        if (activeThreadId && nextSender && (nextSender === user.id || access.isOwner)) {
          void claimAndRunNextRef.current(activeThreadId)
        }
        return
      }

      if (kind === 'chat.turn.steered') {
        const jobId = typeof payload.jobId === 'string' ? payload.jobId : ''
        const instruction = typeof payload.instruction === 'string' ? payload.instruction : ''
        const senderObj = payload.sender as { name?: string } | null
        if (jobId && instruction) {
          setLiveProgress((prev) => ({
            ...prev,
            [jobId]: `Steered by ${senderObj?.name ?? 'collaborator'}: ${instruction.slice(0, 60)}`,
          }))
        }
        return
      }

      if (kind === 'chat.turn.completed' && payload.turn) {
        const done = payload.turn as NoteChatTurn
        if (activeThreadId && done.threadId !== activeThreadId) return
        if (Array.isArray(payload.queue)) setQueue(payload.queue as NoteChatQueueItem[])
        setTurns((prev) => {
          const idx = prev.findIndex((t) => t.jobId === done.jobId)
          if (idx === -1) return [...prev, done]
          const copy = [...prev]
          copy[idx] = done
          return copy
        })
        setLiveProgress((prev) => {
          const next = { ...prev }
          delete next[done.jobId]
          return next
        })
        refreshProposals()
        const nextSender = typeof payload.nextQueuedSenderUserId === 'string' ? payload.nextQueuedSenderUserId : null
        if (activeThreadId && nextSender && (nextSender === user.id || access.isOwner)) {
          void claimAndRunNextRef.current(activeThreadId)
        }
      }
    }

    window.addEventListener('incantly:collab-chat-event', onCollabChat as EventListener)
    return () => {
      window.removeEventListener('incantly:collab-chat-event', onCollabChat as EventListener)
    }
  }, [noteId, user.id, activeThreadId, onRevoked])

  // Privacy: never send unsent draft text over the wire — only boolean typing state!
  const emitTyping = useCallback(
    (typing: boolean) => {
      window.dispatchEvent(
        new CustomEvent('incantly:collab-send-chat-typing', {
          detail: { noteId, threadId: activeThreadId ?? 'draft', typing, preview: '' },
        }),
      )
    },
    [noteId, activeThreadId],
  )

  const handleDraftChange = useCallback(
    (next: string) => {
      setDraft(next)
      const now = Date.now()
      const hasText = next.trim().length > 0
      if (!hasText) {
        window.clearTimeout(typingStopTimer.current)
        emitTyping(false)
        return
      }
      if (now - lastTypingEmitRef.current >= 400) {
        lastTypingEmitRef.current = now
        emitTyping(true)
      }
      window.clearTimeout(typingStopTimer.current)
      typingStopTimer.current = window.setTimeout(() => {
        emitTyping(false)
      }, 2800)
    },
    [emitTyping],
  )

  useEffect(() => () => window.clearTimeout(typingStopTimer.current), [])

  useEffect(() => {
    if (!menuOpen && !plusMenuOpen && !infoOpen) return
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (menuOpen && menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false)
      if (plusMenuOpen && plusRef.current && !plusRef.current.contains(target)) setPlusMenuOpen(false)
      if (infoOpen && menuRef.current && !menuRef.current.contains(target)) setInfoOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        setPlusMenuOpen(false)
        setInfoOpen(false)
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen, plusMenuOpen, infoOpen])

  const claimAndRunNextRef = useRef<(threadId: string) => Promise<void>>(async () => {})

  const executePromptInThread = useCallback(
    async (
      targetThreadId: string,
      displayPrompt: string,
      finalPrompt: string,
      activeTool: StudyTool | null,
      sel?: ChatSelection,
      optimisticJobId?: string,
    ) => {
      setSending(true)
      setError(null)
      try {
        const at = mentionRequest(webPick)
        const webOpt =
          at?.webSearch !== undefined || at?.webScope
            ? { ...(at.webSearch !== undefined ? { webSearch: at.webSearch } : {}), ...(at.webScope ? { webScope: at.webScope } : {}) }
            : mode.webSearch !== undefined || mode.webScope
              ? { ...(mode.webSearch !== undefined ? { webSearch: mode.webSearch } : {}), ...(mode.webScope ? { webScope: mode.webScope } : {}) }
              : {}
        const resolvedScope = scope?.scope ?? { kind: 'NOTE' as const, noteId }
        const resolvedCommand = activeTool || sel ? 'note.assist' : mode.command
        const outcome = await aiApi.ask(
          {
            surface: 'note',
            text: finalPrompt,
            scope: resolvedScope,
            command: resolvedCommand,
            ...webOpt,
            ...(sel ? { selection: sel } : {}),
            ...(activeTool ? { studyTool: activeTool } : {}),
          },
          newIdempotencyKey(),
        )
        setWebPick(null)
        if (outcome.outcome !== 'JOB') {
          if (optimisticJobId) {
            setTurns((prev) => prev.filter((t) => t.jobId !== optimisticJobId))
          }
          setError('Please rephrase with a bit more detail.')
          setSending(false)
          return
        }
        const jobId = outcome.job.id
        const attached = await noteChatApi.attachTurn(noteId, targetThreadId, {
          jobId,
          prompt: finalPrompt,
        })
        setThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId && (t.title === 'New chat' || t.title === 'Shared note chat')
              ? { ...t, title: deriveThreadTitle(displayPrompt) }
              : t,
          ),
        )
        setTurns((prev) => {
          const withoutOpt = optimisticJobId ? prev.filter((t) => t.jobId !== optimisticJobId) : prev
          return withoutOpt.some((t) => t.jobId === attached.jobId) ? withoutOpt : [...withoutOpt, attached]
        })

        let lastBroadcast = 0
        const controller = new AbortController()
        await streamJobEvents(
          jobId,
          -1,
          (ev) => {
            const tool = typeof ev.data?.tool === 'string' ? ev.data.tool : ''
            if (ev.type === 'TOOL_STARTED' && (tool === 'draw_figure' || tool.includes('figure')) && typeof window !== 'undefined') {
              const mode = overlayModeFromTool(ev.data?.figureMode)
              const figId = typeof ev.data?.figureId === 'string' ? ev.data.figureId : undefined
              const targets = figId ? [figId] : getAttachedFigures(noteId)
              if (targets.length > 0) {
                for (const id of targets) {
                  window.dispatchEvent(new CustomEvent('incantly:figure-ai-busy', { detail: { noteId, figureId: id, busy: true, mode } }))
                }
              } else {
                window.dispatchEvent(new CustomEvent('incantly:figure-ai-busy', { detail: { noteId, busy: true, mode } }))
              }
            } else if (
              (ev.type === 'TOOL_FINISHED' && (tool === 'propose_note_edits' || tool === 'draw_figure' || tool.includes('figure'))) ||
              ev.type === 'COMPLETED'
            ) {
              if (ev.type === 'COMPLETED' && typeof window !== 'undefined') {
                clearAttachedFigures(noteId)
                window.dispatchEvent(new CustomEvent('incantly:figure-ai-busy', { detail: { noteId, busy: false } }))
              }
              refreshProposals()
            }
            const label = eventLabel(ev)
            if (label) {
              setLiveProgress((prev) => ({ ...prev, [jobId]: label }))
              const now = Date.now()
              if (now - lastBroadcast > 450) {
                lastBroadcast = now
                void noteChatApi
                  .broadcastProgress(noteId, targetThreadId, { jobId, progress: label })
                  .catch(() => undefined)
              }
            }
          },
          controller.signal,
        ).catch(() => undefined)

        let finalJob: AiJob | null = null
        for (let i = 0; i < 60; i++) {
          const j = await aiApi.job(jobId)
          if (j.status === 'COMPLETED' || j.status === 'FAILED' || j.status === 'CANCELED' || j.status === 'EXPIRED') {
            finalJob = j
            break
          }
          await new Promise((r) => setTimeout(r, 500))
        }
        if (finalJob) {
          refreshProposals()
          const completed = await noteChatApi.completeTurn(noteId, targetThreadId, jobId)
          setTurns((prev) => prev.map((t) => (t.jobId === completed.jobId ? completed : t)))
        }
      } catch (err) {
        setError(apiErrorMessage(err))
      } finally {
        setSending(false)
      }
    },
    [noteId],
  )

  useEffect(() => {
    claimAndRunNextRef.current = async (threadId: string) => {
      try {
        const res = await noteChatApi.claimNextQueueItem(noteId, threadId)
        setQueue(res.queue)
        if (res.item) {
          await executePromptInThread(
            threadId,
            res.item.prompt,
            res.item.prompt,
            (res.item.studyTool as StudyTool | null) ?? null,
          )
        }
      } catch {
        // Ignore contention — atomic FOR UPDATE guarantees at most one winner
      }
    }
  }, [noteId, executePromptInThread])

  async function handleSend(rawText: string) {
    if (!access.canEdit || hasAttachingPaste) return
    const activeTool = studyTool
    const pastedNote = formatPastedFilesNote(pastedFiles)
    const text = activeTool ? studyToolText(activeTool, rawText) : rawText
    const trimmed = text.trim() || (pastedNote ? 'Summarize and explain the attached text file.' : '')
    if (!activeTool && !pastedNote && trimmed.length < MIN_PROMPT) return

    setError(null)
    emitTyping(false)
    setDraft('')
    setStudyTool(null)
    if (pastedFiles.length > 0) clearPastedFiles()

    const noteBlocks = blockAttachments.filter((b) => b.noteId === noteId)
    let finalPrompt = pastedNote ? `${pastedNote}\n\n${trimmed}` : trimmed
    if (noteBlocks.length > 0) {
      const figureAtts = noteBlocks.filter((b) => b.kind === 'figure' && b.targetId)
      if (figureAtts.length > 0) {
        rememberAttachedFigures(
          noteId,
          figureAtts.map((b) => b.targetId),
        )
      }
      finalPrompt = formatBlockAttachmentsPrompt(noteBlocks, finalPrompt)
      clearBlockAttachment()
    }
    const noteSelections = selections.filter((s) => s.noteId === noteId)
    const sel = mergeChatSelections(noteSelections)
    if (noteSelections.length > 0) clearSelection()

    // Optimistically render the user's message + attached figure thumbnail immediately (0ms)
    const optimisticJobId = `optimistic-${Date.now()}`
    const optimisticTurn: NoteChatTurn = {
      jobId: optimisticJobId,
      threadId: activeThreadId ?? 'optimistic-thread',
      prompt: finalPrompt,
      status: 'RUNNING',
      result: null,
      failureCode: null,
      sender: {
        id: user.id,
        name: user.name ?? 'You',
        avatarUrl: null,
      },
      hostSpendSharePct: 0,
      createdAt: new Date().toISOString(),
      completedAt: null,
    }
    setTurns((prev) => [...prev, optimisticTurn])

    try {
      let targetThreadId = activeThreadId
      if (!targetThreadId) {
        const created = await noteChatApi.createThread(noteId, {
          visibility: 'SHARED',
          title: deriveThreadTitle(trimmed),
        })
        targetThreadId = created.id
        setThreads((prev) => (prev.some((t) => t.id === created.id) ? prev : [created, ...prev]))
        setActiveThreadId(created.id)
      }

      // Atomic race-free check: either run immediately or append to FIFO queue
      const queued = await noteChatApi.enqueueMessage(noteId, targetThreadId, {
        prompt: finalPrompt,
        studyTool: activeTool,
      })
      setQueue(queued.queue)
      if (queued.mode === 'QUEUED') {
        setTurns((prev) => prev.filter((t) => t.jobId !== optimisticJobId))
        return
      }
      await executePromptInThread(targetThreadId, trimmed, finalPrompt, activeTool, sel, optimisticJobId)
    } catch (err) {
      setTurns((prev) => prev.filter((t) => t.jobId !== optimisticJobId))
      setError(apiErrorMessage(err))
    }
  }

  async function handleRespondSplit(accept: boolean) {
    if (splitBusy) return
    setSplitBusy(true)
    setError(null)
    try {
      const res = await noteChatApi.respondToSpendSplit(noteId, accept)
      onAccessChange?.(res.access)
      setInfoOpen(false)
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setSplitBusy(false)
    }
  }

  const activeTypers = Object.values(typingPeers)
  const visibleQueue = queue.filter((item) => item.sender?.id !== user.id)
  const {
    pastedFiles,
    attachPastedText,
    removePastedFile,
    clearPastedFiles,
    hasAttaching: hasAttachingPaste,
    hasReady: hasReadyPaste,
  } = usePastedTextAttachments({ noteId, spaceId: space?.id ?? null })
  const splitStatus = access.splitStatus ?? (access.aiChatHostSharePct > 0 ? 'ACCEPTED' : 'NONE')
  const proposedPct = access.proposedHostSharePct ?? access.aiChatHostSharePct
  const sharedTooltip = access.isOwner
    ? 'Shared chat · Visible to collaborators'
    : splitStatus === 'ACCEPTED'
      ? `Shared chat · Host covers ${access.aiChatHostSharePct}%`
      : splitStatus === 'PENDING'
        ? `Shared chat · ${proposedPct}/${100 - proposedPct} spend split offered`
        : 'Shared chat · Using your own AI spend'

  const headerTitle =
    activeThread && activeThread.title !== 'New chat' && activeThread.title !== 'Shared note chat'
      ? activeThread.title
      : turns[0]?.prompt
        ? deriveThreadTitle(turns[0].prompt)
        : 'Chat'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header ref={menuRef} className="relative flex min-h-14 shrink-0 items-center justify-between gap-2 px-3 pt-[env(safe-area-inset-top)] lg:pt-0">
        <button
          type="button"
          onClick={() => {
            setPlusMenuOpen(false)
            setMenuOpen((v) => !v)
          }}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          title={headerTitle}
          className={`inline-flex min-h-9 min-w-0 max-w-[12.5rem] items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60 ${
            menuOpen ? 'bg-surface ring-2 ring-[#2B62D9]' : 'hover:bg-surface'
          }`}
        >
          <span className="truncate">{headerTitle}</span>
          <AppIcon
            name="chevron"
            className={`size-3.5 shrink-0 text-muted transition-transform duration-150 ${menuOpen ? '-rotate-90' : 'rotate-90'}`}
          />
        </button>

        {menuOpen ? (
          <div
            role="dialog"
            aria-label="Chat history"
            className="absolute left-3 top-full z-30 mt-1.5 w-[74%] min-w-[14rem] max-w-[18.5rem] rounded-2xl border border-default bg-raised p-2.5 shadow-[0_10px_28px_rgba(15,23,42,0.12)] animate-[menu-in_160ms_ease-out] motion-reduce:animate-none"
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <h3 className="m-0 text-xs font-semibold text-foreground">Chat History</h3>
            </div>
            <ul className="mt-2 max-h-60 space-y-0.5 overflow-y-auto overscroll-contain">
              <li className="px-2 pb-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-subtle">
                Shared chats
              </li>
              {threads.length > 0 ? (
                threads.map((t) => {
                  const isCurrent = t.id === activeThreadId
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveThreadId(t.id)
                          setMenuOpen(false)
                        }}
                        className={`flex min-h-8 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs transition-colors ${
                          isCurrent ? 'bg-surface font-medium text-foreground' : 'text-foreground/90 hover:bg-surface/70'
                        }`}
                      >
                        <span className="size-2 shrink-0 rounded-full bg-[#2B62D9] shadow-[0_0_6px_rgba(43,98,217,0.75)]" />
                        <span className="min-w-0 flex-1 truncate">{t.title}</span>
                        {isCurrent ? <AppIcon name="check" className="size-3.5 shrink-0 text-[#2B62D9]" /> : null}
                      </button>
                    </li>
                  )
                })
              ) : (
                <li className="px-2 py-1 text-xs text-subtle">No shared chats yet</li>
              )}

              {privateThreads.length > 0 ? (
                <>
                  <li className="px-2 pt-2.5 pb-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-subtle">
                    Personal chats
                  </li>
                  {privateThreads.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          onSelectPrivateThread(t.id)
                        }}
                        className="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs text-foreground/90 transition-colors hover:bg-surface/70"
                      >
                        <AppIcon name="document" className="size-3.5 shrink-0 text-muted" />
                        <span className="min-w-0 flex-1 truncate">{t.title}</span>
                      </button>
                    </li>
                  ))}
                </>
              ) : null}
            </ul>
          </div>
        ) : null}

        {/* Right controls: Glowing profile icon, + (Shared vs Personal), × — all identical size & alignment */}
        <div className="flex shrink-0 items-center gap-0.5">
          <div className="group/shared relative inline-flex items-center" data-shared-chat-indicator="true">
            <button
              type="button"
              aria-label={sharedTooltip}
              aria-expanded={infoOpen}
              onClick={() => {
                if (!access.isOwner && splitStatus === 'ACCEPTED') setInfoOpen((v) => !v)
              }}
              className="relative grid size-9 place-items-center rounded-lg text-[#2B62D9] transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-1.5 rounded-full bg-[#2B62D9]/18 shadow-[0_0_10px_rgba(43,98,217,0.55)] ring-1 ring-[#2B62D9]/40"
              />
              <GlowingProfileIcon className="relative size-4" />
            </button>
            {!infoOpen ? (
              <span
                role="tooltip"
                className="pointer-events-none absolute right-0 top-full z-40 mt-1.5 whitespace-nowrap rounded-lg border border-default bg-canvas px-2.5 py-1.5 text-xs font-medium text-foreground opacity-0 shadow-md transition-opacity duration-150 group-hover/shared:opacity-100 group-focus-within/shared:opacity-100"
              >
                {sharedTooltip}
              </span>
            ) : (
              <div className="absolute right-0 top-full z-50 mt-1.5 w-60 rounded-xl border border-default bg-canvas p-3 text-xs shadow-lg">
                <p className="font-medium text-foreground">Shared AI spend active</p>
                <p className="mt-1 text-muted">
                  Host covers {access.aiChatHostSharePct}% · You cover {100 - access.aiChatHostSharePct}%. You can switch back to your own AI spend anytime.
                </p>
                <button
                  type="button"
                  disabled={splitBusy}
                  onClick={() => void handleRespondSplit(false)}
                  className="mt-2.5 w-full rounded-lg border border-default bg-surface px-2.5 py-1.5 text-center font-medium text-foreground transition-colors hover:bg-raised disabled:opacity-50"
                >
                  {splitBusy ? 'Updating…' : 'Switch to own AI spend'}
                </button>
              </div>
            )}
          </div>

          <div ref={plusRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                setPlusMenuOpen((v) => !v)
              }}
              aria-label="New chat"
              aria-haspopup="menu"
              aria-expanded={plusMenuOpen}
              title="New chat"
              className="grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              <AppIcon name="plus" className="size-5" />
            </button>
            {plusMenuOpen ? (
              <div
                role="menu"
                aria-label="Choose chat type"
                className="absolute right-0 top-full z-40 mt-1.5 w-52 rounded-xl border border-default bg-canvas p-1.5 shadow-lg animate-[menu-in_140ms_ease-out]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setPlusMenuOpen(false)
                    setActiveThreadId(null)
                    setTurns([])
                    setError(null)
                  }}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-surface"
                >
                  <GlowingProfileIcon className="mt-0.5 size-4 shrink-0 text-[#2B62D9]" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-foreground">New shared chat</span>
                    <span className="block text-[0.68rem] text-muted">Visible to collaborators</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setPlusMenuOpen(false)
                    onNewPrivateChat()
                  }}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-surface"
                >
                  <AppIcon name="document" className="mt-0.5 size-4 shrink-0 text-muted" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-foreground">New personal chat</span>
                    <span className="block text-[0.68rem] text-muted">Private to you only</span>
                  </span>
                </button>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onCloseSidebar}
            aria-label="Close chat"
            title="Close chat"
            className="grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground"
          >
            <AppIcon name="close" className="size-5" />
          </button>
        </div>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {loading ? (
          <p className="text-center text-xs text-muted">Loading chat…</p>
        ) : turns.length === 0 ? (
          <div className="flex min-h-full flex-col items-center justify-center px-1 py-6 text-center">
            <AssistantSidebarMascot />
            <h3 className="mt-6 font-display text-[1.75rem] leading-tight tracking-[-0.02em] text-foreground">How can I help?</h3>
            <p className="mt-2 max-w-[18rem] text-sm leading-6 text-muted">
              Answers come from <span className="font-medium text-foreground">this note</span>, shared live with your team.
            </p>
            {access.canEdit ? (
              <ul aria-label="Team suggested prompts" className="mt-7 flex w-full max-w-[20rem] flex-col items-stretch gap-2.5">
                {TEAM_PROMPTS.map((item) => (
                  <li key={item.text}>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => void handleSend(item.text)}
                      className="flex min-h-12 w-full items-center gap-3 rounded-full border border-default bg-raised py-1.5 pl-1.5 pr-4 text-left text-sm text-foreground transition-[border-color,background-color] hover:border-strong hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full ${item.badgeClass}`}>
                        <AppIcon name={item.icon} className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">{item.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          turns.map((turn) => {
            const { answer } = extractAnswer(turn.result)
            const isRunning = turn.status === 'QUEUED' || turn.status === 'RUNNING' || turn.status === 'ACCEPTED'
            const progress = liveProgress[turn.jobId] ?? 'Thinking…'
            const isMe = turn.sender?.id === user.id
            const parsed = parseBlockAttachmentsPrompt(turn.prompt)
            const attachedItems = parsed?.attachments ?? []
            const visiblePrompt = parsed ? parsed.userText : turn.prompt
            return (
              <div key={turn.jobId} className="space-y-3" data-shared-chat-turn={turn.jobId}>
                <div className="flex items-start justify-end gap-2">
                  <div className="min-w-0 max-w-[85%] space-y-1.5">
                    <p className="text-right text-[0.68rem] font-medium text-muted">
                      {isMe ? 'You' : (turn.sender?.name ?? 'Collaborator')}
                      {turn.hostSpendSharePct > 0 ? ` · ${turn.hostSpendSharePct}% host spend` : ''}
                    </p>
                    {attachedItems.length > 0 ? (
                      <div className={attachedItems.length > 1 ? 'grid grid-cols-2 gap-1.5' : ''}>
                        {attachedItems.map((att) => (
                          <div key={att.targetId} className="overflow-hidden rounded-2xl border border-default bg-surface p-1.5">
                            {att.thumbnailDataUrl ? (
                              <img
                                src={att.thumbnailDataUrl}
                                alt={att.title}
                                className={`${attachedItems.length > 1 ? 'max-h-28' : 'max-h-40'} w-full rounded-xl bg-canvas object-contain`}
                              />
                            ) : (
                              <div className="flex items-center gap-1.5 px-2 py-1 text-xs text-muted">
                                <AppIcon name={att.kind === 'figure' ? 'sparkles' : 'code'} className="size-3.5 shrink-0" />
                                <span className="truncate font-medium text-foreground">{att.title}</span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {visiblePrompt ? (
                      <div className="rounded-2xl bg-surface px-3.5 py-2.5 text-sm leading-6 text-foreground">
                        {visiblePrompt}
                      </div>
                    ) : null}
                  </div>
                  <SenderAvatar sender={turn.sender} />
                </div>

                <div className="flex items-start gap-2.5">
                  <AssistantReplyMascot mood={isRunning ? 'working' : turn.status === 'FAILED' ? 'error' : 'happy'} />
                  <div className="min-w-0 flex-1">
                    {isRunning ? (
                      <ThinkingStatus label={progress} />
                    ) : turn.status === 'FAILED' ? (
                      <p className="text-xs text-danger">
                        {turn.failureCode ? `Failed (${turn.failureCode})` : 'The agent could not finish this reply.'}
                      </p>
                    ) : (
                      <StreamingResponse
                        status="complete"
                        announce={false}
                        copyText={answer}
                        sourceIdPrefix={`shared-${turn.jobId}`}
                      >
                        <AnswerText
                          segments={segmentAnswer(answer || 'Done.', new Set()).segments}
                          idPrefix={`shared-${turn.jobId}`}
                          onCite={() => {}}
                        />
                      </StreamingResponse>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}
        {error ? (
          <p role="alert" className="rounded-xl border border-danger bg-danger-surface px-3 py-2 text-xs text-danger">
            {error}
          </p>
        ) : null}
      </div>

      {/* Pending spend-split consent bar for collaborator */}
      {!access.isOwner && splitStatus === 'PENDING' && proposedPct > 0 ? (
        <div
          data-spend-split-offer="true"
          className="mx-3 mb-2 rounded-xl border border-default bg-surface px-3 py-2.5 text-xs"
        >
          <p className="font-medium text-foreground">
            Accept {proposedPct}/{100 - proposedPct} AI spend split?
          </p>
          <p className="mt-0.5 text-muted">
            Host covers {proposedPct}% · You cover {100 - proposedPct}%. Either of you can pull out anytime.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              disabled={splitBusy}
              onClick={() => void handleRespondSplit(true)}
              className="rounded-lg bg-[#2B62D9] px-3 py-1 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {splitBusy ? 'Saving…' : 'Accept split'}
            </button>
            <button
              type="button"
              disabled={splitBusy}
              onClick={() => void handleRespondSplit(false)}
              className="rounded-lg border border-default bg-canvas px-3 py-1 font-medium text-foreground transition-colors hover:bg-raised disabled:opacity-50"
            >
              Use own spend
            </button>
          </div>
        </div>
      ) : null}

      <div className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1">
        {access.canEdit ? (
          <>
            {mentionConfirm ? (
              <StudyMentionPopup
                kind={mentionConfirm}
                onCancel={() => setMentionConfirm(null)}
                onConfirm={(tool, promptText) => {
                  setMentionConfirm(null)
                  setStudyTool(tool)
                  void handleSend(promptText)
                }}
              />
            ) : null}
            {/* Single expanding rounded-top pill: only shown when a study tool is active (e.g. @flashcards / @quiz) or other collaborators are queued/typing */}
            {studyTool !== null || visibleQueue.length > 0 || activeTypers.length > 0 ? (
              <div className="relative z-10 -mb-px flex items-end pl-4 pr-2">
                <div
                  role="group"
                  aria-label="Study tools and live activity"
                  className="inline-flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-1.5 rounded-t-xl border border-b-0 border-default bg-surface px-2 py-1 transition-all duration-200"
                >
                  {studyTool ? (
                    <button
                      type="button"
                      onClick={() => setStudyTool(null)}
                      aria-label={`${studyChipLabel(studyTool)} on. Remove`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B62D9] px-2 py-1 text-xs font-medium text-white transition-opacity hover:opacity-90"
                    >
                      <AppIcon name={studyChips.find((chip) => chip.tool === studyTool)?.icon ?? 'card'} className="size-3.5" />
                      <span>{studyChipLabel(studyTool)}</span>
                      <AppIcon name="close" className="size-3" />
                    </button>
                  ) : null}

                  {studyTool && (visibleQueue.length > 0 || activeTypers.length > 0) ? (
                    <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-default" />
                  ) : null}

                  {visibleQueue.length > 0 || activeTypers.length > 0 ? (
                    <div
                      data-shared-chat-typing="true"
                      aria-live="polite"
                      className="flex items-center gap-2 pr-0.5"
                    >
                      {visibleQueue.map((item, idx) => (
                        <QueuedItemAvatar
                          key={item.id}
                          item={item}
                          position={idx + 1}
                          canCancel={access.isOwner || item.sender?.id === user.id}
                          onCancel={() => {
                            if (!activeThreadId) return
                            void noteChatApi
                              .cancelQueueItem(noteId, activeThreadId, item.id)
                              .then((r) => setQueue(r.queue))
                              .catch(() => undefined)
                          }}
                        />
                      ))}
                      {activeTypers
                        .filter((p) => !visibleQueue.some((q) => q.sender?.id === p.userId))
                        .map((peer) => (
                          <TypingPeerAvatar key={peer.userId} peer={peer} />
                        ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {(() => {
              const runningTurn = turns.find(
                (t) => t.status === 'QUEUED' || t.status === 'RUNNING' || t.status === 'ACCEPTED',
              )
              const canStopRunning = Boolean(
                runningTurn && activeThreadId && (access.isOwner || runningTurn.sender?.id === user.id),
              )
              return (
                <PromptInput
                  id={promptId}
                  value={draft}
                  onValueChange={handleDraftChange}
                  onLongPaste={(text) => void attachPastedText(text)}
                  onSubmit={(text) => void handleSend(text)}
                  maxLength={MAX_PROMPT}
                  allowEmpty={Boolean(studyTool) || hasReadyPaste}
                  canSubmit={!hasAttachingPaste && (hasReadyPaste || canSendWithChip(studyTool, draft, MIN_PROMPT))}
                  loading={canStopRunning && draft.trim().length === 0}
                  onStop={
                    canStopRunning && runningTurn && activeThreadId
                      ? () => void noteChatApi.stopActiveTurn(noteId, activeThreadId, runningTurn.jobId).catch(() => undefined)
                      : undefined
                  }
                  placeholder={
                    runningTurn
                      ? 'Send to queue next, or steer the active reply…'
                      : studyTool
                        ? studyChips.find((c) => c.tool === studyTool)!.placeholder
                        : blockAttachments.length > 1
                          ? `Ask about these ${blockAttachments.length} visuals, or ask for changes…`
                          : blockAttachments.length === 1
                            ? `Ask about "${blockAttachments[0].title}", or ask for changes…`
                            : selections.length > 1
                              ? `Ask about these ${selections.length} passages, or ask for changes…`
                              : selections.length === 1
                                ? 'Ask about the selected text, or ask for changes…'
                                : mode.placeholder
                  }
                  actions={menu}
                  onAction={(value) => setPickedMode(value)}
                  mentions={mentionMenu}
                  onMention={(value) => {
                    if (value === 'quiz') { setMentionConfirm('QUIZ'); return }
                    if (value === 'flashcards') { setMentionConfirm('FLASHCARDS'); return }
                    if (value === 'roadmap') { setStudyTool('ROADMAP'); return }
                    setWebPick(value as WebMention)
                  }}
                  leadingAction={
                    <>
                      <ScopeMenu choices={choices} value={scope} onChange={setPickedScope} />
                      <WebOffToggle
                        off={webPick === 'off'}
                        onToggle={() => setWebPick((pick) => (pick === 'off' ? null : 'off'))}
                      />
                    </>
                  }
                  hint={
                    scope?.kind === 'LIBRARY'
                      ? 'Answers in a shared chat are visible to everyone in this note.'
                      : undefined
                  }
                  header={
                    pastedFiles.length > 0 ||
                    blockAttachments.some((b) => b.noteId === noteId) ||
                    selections.some((s) => s.noteId === noteId) ||
                    studyTool ||
                    chip ||
                    webChip ||
                    (runningTurn && draft.trim().length >= 3) ? (
                      <div className="flex flex-col items-start gap-1.5 px-1">
                        <PastedTextChips files={pastedFiles} onRemove={removePastedFile} />
                        {runningTurn && activeThreadId && draft.trim().length >= 3 ? (
                          <div className="flex w-full items-center justify-between gap-2 rounded-lg bg-surface px-2.5 py-1 text-xs">
                            <span className="truncate text-muted">Agent is replying — Enter queues next</span>
                            <button
                              type="button"
                              onClick={() => {
                                const inst = draft.trim()
                                setDraft('')
                                emitTyping(false)
                                void noteChatApi
                                  .steerActiveTurn(noteId, activeThreadId, { jobId: runningTurn.jobId, instruction: inst })
                                  .catch(() => undefined)
                              }}
                              className="shrink-0 rounded-md bg-[#2B62D9] px-2 py-0.5 text-[0.7rem] font-medium text-white hover:opacity-90"
                            >
                              Steer now
                            </button>
                          </div>
                        ) : null}
                        <AttachmentStack
                          blockAttachments={blockAttachments.filter((b) => b.noteId === noteId)}
                          selections={selections.filter((s) => s.noteId === noteId)}
                          onRemoveBlock={removeBlockAttachment}
                          onRemoveSelection={removeSelection}
                          onClearAll={() => {
                            clearBlockAttachment()
                            clearSelection()
                          }}
                        />
                        {chip ? (
                          <button
                            type="button"
                            onClick={() => setPickedMode(null)}
                            aria-label={`${chip.chip} on. Turn off`}
                            className="group inline-flex min-h-9 items-center"
                          >
                            <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full bg-surface px-2.5 text-xs font-medium text-foreground transition-colors group-hover:bg-canvas">
                              <AppIcon name={chip.icon} className="size-3.5 text-muted" />
                              {chip.chip}
                              <AppIcon name="close" className="size-3.5 text-muted" />
                            </span>
                          </button>
                        ) : null}
                        {studyTool ? (
                          <button
                            type="button"
                            onClick={() => setStudyTool(null)}
                            aria-label={`${studyChipLabel(studyTool)} on. Remove`}
                            className="group inline-flex min-h-9 items-center"
                          >
                            <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full bg-surface px-2.5 text-xs font-medium text-foreground transition-colors group-hover:bg-canvas">
                              <AppIcon name={studyChips.find((c) => c.tool === studyTool)!.icon} className="size-3.5 text-muted" />
                              {studyChipLabel(studyTool)}
                              <AppIcon name="close" className="size-3.5 text-muted" />
                            </span>
                          </button>
                        ) : null}
                        {webChip ? (
                          <button
                            type="button"
                            onClick={() => setWebPick(null)}
                            aria-label={`${webChip.label} on. Turn off`}
                            className="group inline-flex min-h-9 items-center"
                          >
                            <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full bg-surface px-2.5 text-xs font-medium text-foreground transition-colors group-hover:bg-canvas">
                              <AppIcon name={webChip.icon} className="size-3.5 text-muted" />
                              {webChip.label}
                              <AppIcon name="close" className="size-3.5 text-muted" />
                            </span>
                          </button>
                        ) : null}
                      </div>
                    ) : null
                  }
                />
              )
            })()}
          </>
        ) : (
          <p className="rounded-xl bg-surface px-3 py-2 text-center text-xs text-muted">
            View-only access — you can watch this shared AI chat in real time.
          </p>
        )}
      </div>
    </div>
  )
}
