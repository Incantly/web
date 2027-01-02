'use client'

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { proposalsApi } from '@/lib/api/proposals'
import { libraryApi } from '@/lib/api/library'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import katex from 'katex'
import type { AiCommand, AiImageAttachment, AnswerCitation, GroundedAnswer, PendingApproval, RunClarifyOption } from '../../../lib/api/ai'
import { useCurrentUser } from '../SessionGate'
import { mergeChatSelections, useAssistant } from '@/hooks/use-assistant'
import { useLibrary } from '@/hooks/use-library'
import { useNavigation } from '@/hooks/use-navigation'
import { useNotes } from '@/hooks/use-notes'
import { useNoteProposalsQuery } from '@/hooks/use-note-suggestions'
import { useSharedNotes } from '@/hooks/use-shared-notes'
import { formatPastedFilesNote, usePastedTextAttachments } from '@/hooks/use-pasted-text-attachments'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'
import { AppIcon, type IconName } from '../AppIcon'
import { MermaidDiagram } from '../MermaidDiagram'
import { extractPublicHost } from '../SiteFavicon'
import type { EvidenceTarget } from '../workspace/ContextSearch'
import { suggestionBlockId, suggestionCountLabel } from '../workspace/suggestionModel'
import { sourceKindMeta, type NoteRecord, type SourceRecord, type SpaceRecord } from '../workspace/model'
import { AssistantSidebarMascot } from '../workspace/AssistantMascotButton'
import { rememberAttachedFigures } from './figurePromptMode'
import { SidePanel, useMediaQuery } from '../workspace/sidePanel'
import { iconButton } from '../workspace/ui'
import { canRetry, chatModes, citationKind, citationLinks, clarifyKey, editsNotStored, type ActivityStep, mentionChip, mentionMenu, mentionRequest, modeRequest, resolveMode, isGroundedAnswer, isNoteAssist, isPracticeQuestions, locatorLabel, MAX_PROMPT, mergeWebSources, MIN_PROMPT, paperByline, paperIds, resolveCitations, revealSegments, segmentAnswer, textLength, answerBlocks, WEB_BUSY_MESSAGE, webSearchBusy, type AnswerSegment, type AssistantTurn, type InlineNode, type ResolvedCitation, type ScopeChoice, type ScopeKind, type Turn, type WebMention } from './aiModel'
import { Citation, Citations, citationTargetId, type CitationItem } from './Citations'
import { PromptInput, type PromptAction } from './PromptInput'
import { AttachmentStack } from './AttachmentStack'
import { PastedTextChips } from './PastedTextChips'
import { formatBlockAttachmentsPrompt, parseBlockAttachmentsPrompt } from './blockAttachmentPreview'
import { StreamingResponse } from './StreamingResponse'
import { SharedNoteChat } from './SharedNoteChat'
import { noteChatApi, type NoteChatAccess } from '@/lib/api/noteChat'
import { StudyCards } from './StudyCard'
import { StudyMentionPopup, type StudyMentionKind } from './StudyMentionPopup'
import { AssistantReplyMascot, ThinkingStatus, type ReplyMascotMood } from './ThinkingStates'
import { createNewThread, isEmptyThread, loadThreadIndex, recordThreadActivity, removeThread, switchThread, type ChatThreadIndex, type ChatThreadMeta } from './chatThreads'
import { canSendWithChip, studyChipLabel, studyChips, studyChipsAvailable, studyToolText, type StudyTool } from './studyCardModel'
import { useAssistantChat } from './useAssistantChat'

type Lookup = {
  notes: NoteRecord[]
  sources: SourceRecord[]
  target: EvidenceTarget
  space?: SpaceRecord
  canEditNote?: (noteId: string) => boolean
  onSaveWebSource?: (url: string, title: string) => Promise<void>
}

export type AssistantContext = { note?: { id: string; title: string }; space?: SpaceRecord }

/** Scopes on offer where the user is. Everything (LIBRARY) is always listed but never picked for them. */
export function scopeChoices({ note, space }: AssistantContext): ScopeChoice[] {
  const choices: ScopeChoice[] = []
  if (note) choices.push({ kind: 'NOTE', scope: { kind: 'NOTE', noteId: note.id }, label: 'This note' })
  if (space?.status === 'ACTIVE') choices.push({ kind: 'SPACE', scope: { kind: 'SPACE', spaceId: space.id }, label: note ? 'This note’s Space' : 'This Space' })
  choices.push({ kind: 'LIBRARY', scope: { kind: 'LIBRARY' }, label: 'All notes and sources' })
  return choices
}

const scopeIcon: Record<ScopeKind, IconName> = { NOTE: 'document', SPACE: 'space', SELECTED_SOURCES: 'library', LIBRARY: 'library' }

function suggestions(kind: ScopeKind | undefined): { text: string; command: AiCommand; icon: IconName; badgeClass: string }[] {
  const subject = kind === 'NOTE' ? 'this note' : kind === 'SPACE' ? 'this Space' : 'my notes'
  return [
    { text: `What are the key ideas in ${subject}?`, command: 'ask', icon: 'sparkles', badgeClass: 'bg-[#2B62D9]/12 text-[#2B62D9]' },
    kind === 'NOTE'
      ? { text: 'Suggest ways to make this note clearer', command: 'note.assist', icon: 'edit', badgeClass: 'bg-[#F59E0B]/14 text-[#D97706]' }
      : { text: `Explain the hardest part of ${subject} simply`, command: 'ask', icon: 'quote', badgeClass: 'bg-[#F59E0B]/14 text-[#D97706]' },
    { text: `Quiz me on ${subject}`, command: 'practice', icon: 'card', badgeClass: 'bg-[#10B981]/14 text-[#059669]' },
  ]
}

function resetTime(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** Each note (or Space, or the rest of the workspace) keeps its own conversation. */
export function threadKey({ note, space }: AssistantContext) {
  return note ? `note:${note.id}` : space ? `space:${space.id}` : 'workspace'
}

/**
 * The AI chat. Docks beside the content from `lg` up, a full-height sheet below. Every question is
 * answered from the user's own material in the chosen scope, with citations back to it.
 */
function formatShortAge(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (diffSec < 60) return 'Just now'
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function AssistantPanel() {
  const { closeAssistant: onClose, assistantPrompt } = useWorkspaceUI()
  // Leaving the note hides the chat; it comes back if it was still open on the next note.
  const { context, open } = useAssistant()
  const userId = useCurrentUser().id
  const scopeKey = threadKey(context)
  const [threadState, setThreadState] = useState<{ key: string; index: ChatThreadIndex }>(() => ({
    key: `${userId}:${scopeKey}`,
    index: loadThreadIndex(userId, scopeKey),
  }))

  const expectedKey = `${userId}:${scopeKey}`
  const index = threadState.key === expectedKey ? threadState.index : loadThreadIndex(userId, scopeKey)
  if (threadState.key !== expectedKey) {
    setThreadState({ key: expectedKey, index })
  }

  const updateIndex = (next: ChatThreadIndex) => setThreadState({ key: expectedKey, index: next })
  const handleNewChat = () => updateIndex(createNewThread(userId, scopeKey, index))
  const handleSelectThread = (threadId: string) => updateIndex(switchThread(userId, scopeKey, index, threadId))
  const handleDeleteThread = (threadId: string) => updateIndex(removeThread(userId, scopeKey, index, threadId))
  const handleMessageSent = (threadId: string, text: string) =>
    updateIndex(recordThreadActivity(userId, scopeKey, index, threadId, text))

  const noteId = context.note?.id ?? null
  const [sharedState, setSharedState] = useState<{
    noteId: string | null
    loaded: boolean
    access: NoteChatAccess | null
    threads: Array<{ id: string; title: string }>
  }>(() => ({ noteId: null, loaded: false, access: null, threads: [] }))
  const [selectedSharedThreadId, setSelectedSharedThreadId] = useState<string | null | undefined>(undefined)
  const [preferPrivate, setPreferPrivate] = useState(false)
  const [revokedNotice, setRevokedNotice] = useState<string | null>(null)

  const sharedAccess = sharedState.noteId === noteId ? sharedState.access : null
  const sharedThreads = sharedState.noteId === noteId ? sharedState.threads : []
  const sharedLoading = Boolean(noteId && (sharedState.noteId !== noteId || !sharedState.loaded))

  const setSharedAccess = (next: NoteChatAccess | null | ((prev: NoteChatAccess | null) => NoteChatAccess | null)) => {
    setSharedState((prev) => {
      const current = prev.noteId === noteId ? prev.access : null
      const resolved = typeof next === 'function' ? next(current) : next
      return { ...prev, noteId, loaded: true, access: resolved }
    })
  }

  useEffect(() => {
    setPreferPrivate(false)
    setSelectedSharedThreadId(undefined)
    setRevokedNotice(null)
    if (!noteId) {
      setSharedState({ noteId: null, loaded: true, access: null, threads: [] })
      return
    }
    let cancelled = false
    const refreshAccess = () => {
      void noteChatApi
        .listThreads(noteId)
        .then((res) => {
          if (cancelled) return
          setSharedState({
            noteId,
            loaded: true,
            access: res.access,
            threads: res.threads
              .filter((t) => t.visibility === 'SHARED')
              .map((t) => ({ id: t.id, title: t.title })),
          })
        })
        .catch(() => {
          if (!cancelled) {
            setSharedState({ noteId, loaded: true, access: null, threads: [] })
          }
        })
    }
    refreshAccess()
    const onShared = (e: CustomEvent<{ noteId?: string }>) => {
      if (e.detail?.noteId === noteId) refreshAccess()
    }
    const onChatEvent = (e: CustomEvent<{ noteId?: string; event?: { kind?: string; payload?: Record<string, unknown> } }>) => {
      if (e.detail?.noteId !== noteId) return
      const kind = e.detail.event?.kind
      if (kind === 'chat.access.revoked' && e.detail.event?.payload?.userId === userId) {
        setSharedState((prev) => ({
          ...prev,
          noteId,
          loaded: true,
          access: prev.access
            ? { ...prev.access, canViewSharedChat: false, hasSharedCollaborators: false, aiChatHostSharePct: 0 }
            : prev.access,
        }))
        setRevokedNotice('Shared AI chat was turned off — you’re now in your own private chat.')
      } else if (kind === 'chat.access.updated' && e.detail.event?.payload?.userId === userId) {
        setRevokedNotice(null)
        refreshAccess()
      }
    }
    window.addEventListener('incantly:note-shared', onShared as EventListener)
    window.addEventListener('incantly:collab-chat-event', onChatEvent as EventListener)
    return () => {
      cancelled = true
      window.removeEventListener('incantly:note-shared', onShared as EventListener)
      window.removeEventListener('incantly:collab-chat-event', onChatEvent as EventListener)
    }
  }, [noteId, userId])

  const sharedAvailable = Boolean(
    noteId &&
      sharedAccess &&
      ((sharedAccess.isOwner && sharedAccess.hasSharedCollaborators) ||
        (!sharedAccess.isOwner && sharedAccess.canViewSharedChat)),
  )
  const useSharedMode = sharedAvailable && !preferPrivate

  const visiblePrivateThreads = useMemo(
    () => index.threads.filter((t) => !isEmptyThread(userId, scopeKey, t)),
    [index.threads, userId, scopeKey],
  )

  // A hand-off from ⌘K ("Ask AI about …") remounts the body so its box starts with that text.
  return <SidePanel open={open} onClose={onClose} title="Chat" bare>
    {open ? (
      sharedLoading ? (
        <div className="flex h-full flex-col justify-between p-4" aria-busy="true" aria-label="Loading chat">
          <div className="space-y-3">
            <div className="h-5 w-36 animate-pulse rounded-md bg-surface" />
            <div className="h-16 w-4/5 animate-pulse rounded-2xl bg-surface" />
            <div className="ml-auto h-12 w-2/3 animate-pulse rounded-2xl bg-surface" />
          </div>
          <div className="h-24 w-full animate-pulse rounded-2xl bg-surface" />
        </div>
      ) : useSharedMode && noteId && sharedAccess ? (
        <SharedNoteChat
          noteId={noteId}
          space={context.space}
          access={sharedAccess}
          initialThreadId={selectedSharedThreadId}
          privateThreads={visiblePrivateThreads}
          onSelectPrivateThread={(id) => {
            handleSelectThread(id)
            setPreferPrivate(true)
          }}
          onNewPrivateChat={() => {
            handleNewChat()
            setPreferPrivate(true)
          }}
          onAccessChange={setSharedAccess}
          onRevoked={() => {
            setSharedAccess((prev) =>
              prev ? { ...prev, canViewSharedChat: false, hasSharedCollaborators: false, aiChatHostSharePct: 0 } : prev,
            )
            setPreferPrivate(false)
            setRevokedNotice('Shared AI chat was turned off — you’re now in your own private chat.')
          }}
          onCloseSidebar={onClose}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {revokedNotice ? (
            <div role="status" className="mx-3 mt-2 flex items-center justify-between gap-2 rounded-lg bg-surface px-3 py-1.5 text-xs text-muted">
              <span>{revokedNotice}</span>
              <button type="button" onClick={() => setRevokedNotice(null)} className="font-medium text-foreground">Dismiss</button>
            </div>
          ) : null}
          <ChatBody
            key={`${scopeKey}:${index.activeId}:${assistantPrompt.id}`}
            scopeKey={scopeKey}
            threadId={index.activeId}
            threads={visiblePrivateThreads}
            activeThreadTitle={index.threads.find((t) => t.id === index.activeId)?.title}
            hasSharedChat={sharedAvailable}
            sharedThreads={sharedThreads}
            onSelectSharedChat={(sharedId) => {
              setSelectedSharedThreadId(sharedId)
              setPreferPrivate(false)
            }}
            onNewSharedChat={() => {
              setSelectedSharedThreadId(null)
              setPreferPrivate(false)
            }}
            onNewChat={handleNewChat}
            onSelectThread={handleSelectThread}
            onDeleteThread={handleDeleteThread}
            onMessageSent={handleMessageSent}
            onClose={onClose}
            context={context}
            initialDraft={assistantPrompt.text}
          />
        </div>
      )
    ) : null}
  </SidePanel>
}

function ChatThreadPicker({
  threads,
  activeId,
  activeTitle,
  canCreateNew,
  hasSharedChat,
  sharedThreads = [],
  onSelectSharedChat,
  onNewSharedChat,
  onNewChat,
  onSelect,
  onDelete,
  onCloseSidebar,
}: {
  threads: ChatThreadMeta[]
  activeId: string
  activeTitle?: string
  canCreateNew: boolean
  hasSharedChat?: boolean
  sharedThreads?: Array<{ id: string; title: string }>
  onSelectSharedChat?: (threadId?: string) => void
  onNewSharedChat?: () => void
  onNewChat: () => void
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onCloseSidebar: () => void
}) {
  const [open, setOpen] = useState(false)
  const [plusOpen, setPlusOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const displayTitle = activeTitle && activeTitle !== 'New chat' ? activeTitle : 'Chat'

  useEffect(() => {
    if (!open && !plusOpen) return
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) {
        setOpen(false)
        setPlusOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        setPlusOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey, true) }
  }, [open, plusOpen])

  const trimmed = query.trim().toLowerCase()
  const filtered = trimmed
    ? threads.filter((thread) => thread.title.toLowerCase().includes(trimmed))
    : threads

  return (
    <header ref={ref} className="relative flex min-h-14 shrink-0 items-center justify-between gap-2 px-3 pt-[env(safe-area-inset-top)] lg:pt-0">
      <button
        type="button"
        onClick={() => {
          setOpen((value) => {
            if (value) setQuery('')
            return !value
          })
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={menuId}
        title={displayTitle}
        className={`inline-flex min-h-9 min-w-0 max-w-[12.5rem] items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60 ${
          open ? 'bg-surface ring-2 ring-[#2B62D9]' : 'hover:bg-surface'
        }`}
      >
        <span className="truncate">{displayTitle}</span>
        <AppIcon
          name="chevron"
          className={`size-3.5 shrink-0 text-muted transition-transform duration-150 ${open ? '-rotate-90' : 'rotate-90'}`}
        />
      </button>

      <div className="relative flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() => {
            if (hasSharedChat && onNewSharedChat) {
              setOpen(false)
              setPlusOpen((v) => !v)
              return
            }
            onNewChat()
            setOpen(false)
            setQuery('')
          }}
          disabled={!hasSharedChat && !canCreateNew}
          className={`${iconButton} disabled:cursor-default disabled:opacity-35`}
          aria-label="New chat"
          title={hasSharedChat || canCreateNew ? 'New chat' : 'Already in a new chat'}
        >
          <AppIcon name="plus" className="size-5" />
        </button>
        {plusOpen && hasSharedChat && onNewSharedChat ? (
          <div
            role="menu"
            aria-label="Choose chat type"
            className="absolute right-10 top-full z-40 mt-1.5 w-52 rounded-xl border border-default bg-canvas p-1.5 shadow-lg animate-[menu-in_140ms_ease-out]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setPlusOpen(false)
                onNewSharedChat()
              }}
              className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-surface"
            >
              <span className="mt-1 size-2.5 shrink-0 rounded-full bg-[#2B62D9] shadow-[0_0_6px_rgba(43,98,217,0.75)]" />
              <span className="min-w-0">
                <span className="block text-xs font-medium text-foreground">New shared chat</span>
                <span className="block text-[0.68rem] text-muted">Visible to collaborators</span>
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setPlusOpen(false)
                onNewChat()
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
        <button type="button" onClick={onCloseSidebar} className={iconButton} aria-label="Close chat" title="Close chat">
          <AppIcon name="close" className="size-5" />
        </button>
      </div>

      {open ? (
        <div
          id={menuId}
          role="dialog"
          aria-label="Chat history"
          className="absolute left-3 top-full z-30 mt-1.5 w-[70%] min-w-[13.5rem] max-w-[18rem] rounded-2xl border border-default bg-raised p-2.5 shadow-[0_10px_28px_rgba(15,23,42,0.12)] animate-[menu-in_160ms_ease-out] motion-reduce:animate-none"
        >
          {/* Card top bar: Chat History + compact Incantly-blue + button */}
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h3 className="m-0 text-xs font-semibold text-foreground">Chat History</h3>
            <button
              type="button"
              onClick={() => {
                onNewChat()
                setOpen(false)
                setQuery('')
              }}
              disabled={!canCreateNew}
              aria-label="Start new chat"
              title={canCreateNew ? 'New chat' : 'Already in a new chat'}
              className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md bg-[#2B62D9] text-white transition-colors hover:bg-[#2354BE] disabled:cursor-default disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60"
            >
              <AppIcon name="plus" className="size-3.5" />
            </button>
          </div>

          {/* Search bar matching exact width of chat rows */}
          <div className="relative mt-2 w-full">
            <AppIcon
              name="search"
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search chats…"
              aria-label="Search chats"
              className="h-8 w-full rounded-full bg-surface pl-8 pr-2.5 text-xs text-foreground placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-[#2B62D9]/35 [&::-webkit-search-cancel-button]:hidden"
            />
          </div>

          {/* Compact sessions list matching search bar width */}
          <ul className="mt-1.5 max-h-48 w-full space-y-0.5 overflow-y-auto overscroll-contain">
            {hasSharedChat && onSelectSharedChat ? (
              <li className="mb-1 border-b border-default pb-1">
                <span className="block px-2 pb-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-subtle">
                  Shared chats
                </span>
                {sharedThreads.length > 0 ? (
                  sharedThreads.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        onSelectSharedChat(st.id)
                        setOpen(false)
                        setQuery('')
                      }}
                      className="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs font-medium text-foreground transition-colors hover:bg-surface"
                    >
                      <span className="size-2 shrink-0 rounded-full bg-[#2B62D9] shadow-[0_0_6px_rgba(43,98,217,0.75)]" />
                      <span className="min-w-0 flex-1 truncate">{st.title}</span>
                    </button>
                  ))
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSharedChat(undefined)
                      setOpen(false)
                      setQuery('')
                    }}
                    className="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs font-medium text-foreground transition-colors hover:bg-surface"
                  >
                    <span className="size-2 shrink-0 rounded-full bg-[#2B62D9] shadow-[0_0_6px_rgba(43,98,217,0.75)]" />
                    <span className="min-w-0 flex-1 truncate">Shared chat</span>
                  </button>
                )}
              </li>
            ) : null}
            {filtered.length ? (
              filtered.map((thread) => {
                const isCurrent = thread.id === activeId
                return (
                  <li key={thread.id} className="group/row relative flex w-full items-center">
                    <button
                      type="button"
                      onClick={() => { onSelect(thread.id); setOpen(false); setQuery('') }}
                      className={`flex min-h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1 pr-7 text-left text-xs transition-colors ${
                        isCurrent ? 'bg-surface font-medium text-foreground' : 'text-foreground/90 hover:bg-surface/70'
                      }`}
                    >
                      <AppIcon name="comment" className={`size-3.5 shrink-0 ${isCurrent ? 'text-[#2B62D9]' : 'text-muted'}`} />
                      <span className="min-w-0 flex-1 truncate">{thread.title}</span>
                      <span className="shrink-0 text-[0.65rem] text-subtle group-hover/row:opacity-0">{formatShortAge(thread.updatedAt)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        onDelete(thread.id)
                        if (threads.length <= 1) setOpen(false)
                      }}
                      aria-label={`Delete chat: ${thread.title}`}
                      title="Delete chat"
                      className="absolute right-1 grid size-6 cursor-pointer place-items-center rounded-md text-subtle opacity-0 transition-[opacity,background-color,color] hover:bg-danger-surface hover:text-danger group-hover/row:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/50"
                    >
                      <AppIcon name="trash" className="size-3" />
                    </button>
                  </li>
                )
              })
            ) : (
              <li className="px-2 py-3 text-center text-xs text-muted">No matching chats</li>
            )}
          </ul>
        </div>
      ) : null}
    </header>
  )
}

function ChatBody({
  scopeKey,
  threadId,
  threads,
  activeThreadTitle,
  hasSharedChat,
  sharedThreads,
  onSelectSharedChat,
  onNewSharedChat,
  onNewChat,
  onSelectThread,
  onDeleteThread,
  onMessageSent,
  onClose,
  context,
  initialDraft,
}: {
  scopeKey: string
  threadId: string
  threads: ChatThreadMeta[]
  activeThreadTitle?: string
  hasSharedChat?: boolean
  sharedThreads?: Array<{ id: string; title: string }>
  onSelectSharedChat?: (threadId?: string) => void
  onNewSharedChat?: () => void
  onNewChat: () => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onMessageSent: (threadId: string, text: string) => void
  onClose: () => void
  context: AssistantContext
  initialDraft: string
}) {
  const userId = useCurrentUser().id
  const { allowance, refreshAllowance, selections, removeSelection, clearSelection, blockAttachments, removeBlockAttachment, clearBlockAttachment } = useAssistant()
  const { notes } = useNotes()
  const { sources } = useLibrary()
  const { evidenceTarget: target } = useNavigation()
  const chat = useAssistantChat(userId, scopeKey, threadId, { onLimitReached: refreshAllowance })
  const choices = useMemo(() => scopeChoices(context), [context])
  const [picked, setPicked] = useState<ScopeKind | null>(null)
  // A pick holds while it is on offer; otherwise the narrowest context wins. Everything is only ever an explicit pick.
  // Selected note text or an attached figure/diagram always targets the open note.
  const scope = ((selections.length > 0 || blockAttachments.length > 0) ? choices.find((choice) => choice.kind === 'NOTE') : undefined) ?? choices.find((choice) => choice.kind === picked) ?? choices.find((choice) => choice.kind !== 'LIBRARY') ?? null
  const [pickedMode, setMode] = useState<string | null>(null)
  const modes = chatModes(scope?.kind)
const ADD_IMAGE_ACTION = '__add_image__'
const MAX_CHAT_IMAGES = 3
const MAX_CHAT_IMAGE_DIM = 1024

function compressChatImageFile(file: File): Promise<AiImageAttachment | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onerror = () => resolve(null)
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : ''
      if (!rawUrl.startsWith('data:image/')) { resolve(null); return }
      const img = new Image()
      img.onerror = () => resolve({ dataUrl: rawUrl, name: file.name })
      img.onload = () => {
        const scale = Math.min(1, MAX_CHAT_IMAGE_DIM / Math.max(img.width || 1, img.height || 1))
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) { resolve({ dataUrl: rawUrl, name: file.name }); return }
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        const compressed = canvas.toDataURL('image/jpeg', 0.84)
        resolve({ dataUrl: compressed, name: file.name })
      }
      img.src = rawUrl
    }
    reader.readAsDataURL(file)
  })
}

  const mode = resolveMode(scope?.kind, pickedMode)
  // The default needs no chip; a picked mode shows one that turns it off.
  const chip = mode === modes[0] ? null : mode
  const [attachedImages, setAttachedImages] = useState<AiImageAttachment[]>([])
  const imageInputRef = useRef<HTMLInputElement>(null)
  const addImageFiles = async (files: File[]) => {
    const remaining = Math.max(0, MAX_CHAT_IMAGES - attachedImages.length)
    if (remaining === 0) return
    const picked = files.filter((f) => f.type.startsWith('image/')).slice(0, remaining)
    if (!picked.length) return
    const encoded = (await Promise.all(picked.map(compressChatImageFile))).filter((x): x is AiImageAttachment => Boolean(x))
    if (encoded.length) setAttachedImages((prev) => [...prev, ...encoded].slice(0, MAX_CHAT_IMAGES))
  }
  const menu: PromptAction[] = [
    {
      value: ADD_IMAGE_ACTION,
      label: 'Add image',
      description: 'Attach a graph, diagram, or photo to recreate or explain.',
      icon: 'upload',
      disabled: attachedImages.length >= MAX_CHAT_IMAGES,
    },
    ...modes.map((item) => ({ value: item.key, label: item.label, description: item.description, icon: item.icon })),
  ]
  // The @-menu's pick (or the web-off toggle): the web scope for the next submission only.
  const [webPick, setWebPick] = useState<WebMention | null>(null)
  const webChip = webPick ? mentionChip(webPick) : null
  const [draft, setDraft] = useState(initialDraft)
  // The study chip in the box (roadmap or flashcards); it rides on the next send only.
  const [studyTool, setStudyTool] = useState<StudyTool | null>(null)
  const [mentionConfirm, setMentionConfirm] = useState<StudyMentionKind | null>(null)
  const chipsOn = studyChipsAvailable(scope?.kind)
  const activeTool = chipsOn ? studyTool : null
  const { clearAssistantPrompt } = useWorkspaceUI()
  // The box has the handed-off text now; moving to another note shouldn't bring it back.
  useEffect(() => { clearAssistantPrompt() }, [clearAssistantPrompt])
  const limited = allowance.data ? allowance.data.remainingUsd <= 0 : false
  const limitReset = allowance.data ? resetTime(allowance.data.resetsAt) : null
  const client = useQueryClient()
  const { shared: sharedNotes } = useSharedNotes()
  const activeSpace = context.space?.status === 'ACTIVE' ? context.space : undefined
  const {
    pastedFiles,
    attachPastedText,
    removePastedFile,
    clearPastedFiles,
    hasAttaching: hasAttachingPaste,
    hasReady: hasReadyPaste,
  } = usePastedTextAttachments({ noteId: context.note?.id ?? null, spaceId: activeSpace?.id ?? null })
  const onSaveWebSource = async (url: string, title: string) => {
    const cleanTitle = title.trim().slice(0, 180) || url.slice(0, 120)
    await libraryApi.createSource(
      {
        kind: 'WEB_PAGE',
        title: cleanTitle,
        url,
        sensitivity: 'PUBLIC',
        ...(activeSpace ? { spaceIds: [activeSpace.id] } : {}),
      },
      newIdempotencyKey(),
    )
    void client.invalidateQueries({ queryKey: ['library'] })
    void client.invalidateQueries({ queryKey: ['sources'] })
    void client.invalidateQueries({ queryKey: ['spaces'] })
  }
  const lookup: Lookup = {
    notes,
    sources,
    target,
    space: activeSpace,
    canEditNote: (targetNoteId) => {
      const grant = sharedNotes.find((item) => item.note.id === targetNoteId)
      return grant ? grant.role !== 'VIEWER' : true
    },
    onSaveWebSource,
  }

  const tooShort = draft.trim().length > 0 && draft.trim().length < MIN_PROMPT
  const hint = limited ? `You’ve used today’s AI allowance${limitReset ? `. It resets at ${limitReset}` : ''}.`
    : !scope ? 'Choose what to search first.'
    : tooShort ? 'Type a little more.'
    : draft.length > MAX_PROMPT ? `Keep it under ${MAX_PROMPT.toLocaleString()} characters.` : undefined

  /**
   * The composer sends the active "+"-menu mode (a web mode adds `webSearch`/`webScope`),
   * overridden for this submission by the @-menu's pick (or the web-off toggle); a welcome
   * suggestion sends its own plain command instead.
   */
  function send(rawText: string, command?: AiCommand) {
    if (!scope || limited || hasAttachingPaste) return
    const imagesToSend = attachedImages.length > 0 ? [...attachedImages] : undefined
    const pastedNote = formatPastedFilesNote(pastedFiles)
    const baseText =
      rawText.trim() ||
      (imagesToSend ? 'Recreate this interactive figure in my note.' : pastedNote ? 'Summarize and explain the attached text file.' : '')
    const text = pastedNote ? `${pastedNote}\n\n${baseText}` : baseText
    if (pastedFiles.length > 0) clearPastedFiles()
    if (imagesToSend) setAttachedImages([])
    if (activeTool && !command) {
      const promptText = studyToolText(activeTool, text)
      onMessageSent(threadId, promptText)
      chat.send(promptText, scope, 'note.assist', undefined, undefined, activeTool, imagesToSend)
      setDraft('')
      setStudyTool(null)
      return
    }
    const at = mentionRequest(webPick)
    onMessageSent(threadId, baseText)
    // Attached figures/diagrams and/or selected text ranges all target the note assistant.
    if ((selections.length > 0 || blockAttachments.length > 0 || Boolean(imagesToSend)) && scope.kind === 'NOTE') {
      const mergedSelection = selections.length > 0 ? mergeChatSelections(selections) : undefined
      const finalPrompt = blockAttachments.length > 0
        ? formatBlockAttachmentsPrompt(blockAttachments, text)
        : text
      const figureAtts = blockAttachments.filter((a) => a.kind === 'figure' && a.targetId)
      if (figureAtts.length > 0 && figureAtts[0]?.noteId) {
        rememberAttachedFigures(
          figureAtts[0].noteId,
          figureAtts.map((a) => a.targetId),
        )
      }
      chat.send(finalPrompt, scope, 'note.assist', mergedSelection, at, undefined, imagesToSend)
      if (selections.length > 0) clearSelection()
      if (blockAttachments.length > 0) clearBlockAttachment()
    } else if (command) {
      chat.send(text, scope, command, undefined, undefined, undefined, imagesToSend)
    } else {
      const web = modeRequest(mode)
      chat.send(text, scope, web.command, undefined, at ?? (web.webSearch ? { webSearch: true as const, webScope: web.webScope ?? 'web' } : undefined), undefined, imagesToSend)
    }
    setDraft('')
    // The @-menu (and the web-off toggle) pick one submission only: reset, so the next question
    // is automatic again unless the user picks again.
    setWebPick(null)
  }

  function handleDelete(targetThreadId: string) {
    // Cancel any in-flight backend job before removing the active thread
    if (targetThreadId === threadId && chat.active) {
      chat.stop(chat.active)
    }
    onDeleteThread(targetThreadId)
  }

  const promptId = useId()
  const canCreateNew = chat.turns.length > 0

  return <div className="flex min-h-0 flex-1 flex-col">
    <ChatThreadPicker
      threads={threads}
      activeId={threadId}
      activeTitle={activeThreadTitle}
      canCreateNew={canCreateNew}
      hasSharedChat={hasSharedChat}
      sharedThreads={sharedThreads}
      onSelectSharedChat={onSelectSharedChat}
      onNewSharedChat={onNewSharedChat}
      onNewChat={onNewChat}
      onSelect={onSelectThread}
      onDelete={handleDelete}
      onCloseSidebar={onClose}
    />

    <Thread turns={chat.turns} scope={scope} lookup={lookup} disabled={!scope || limited}
      onSuggest={(text, command) => send(text, command)} onRetry={chat.retry} onClarify={chat.clarify} onRevealed={chat.markRevealed}
      onApproval={(turn, toolCallId, decision) => void chat.decideApproval(turn, toolCallId, decision)}
      onAnswer={(turn, option) => void chat.answerClarification(turn, option)} />

    <div className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
      {mentionConfirm ? (
        <StudyMentionPopup
          kind={mentionConfirm}
          onCancel={() => setMentionConfirm(null)}
          onConfirm={(tool, promptText) => {
            setMentionConfirm(null)
            const noteScope = choices.find((c) => c.kind === 'NOTE') ?? scope
            if (!noteScope || limited) return
            onMessageSent(threadId, promptText)
            chat.send(promptText, noteScope, 'note.assist', undefined, undefined, tool)
            setDraft('')
            setStudyTool(null)
          }}
        />
      ) : null}
      {activeTool ? (
        <div className="relative z-10 -mb-px flex items-end gap-2 pl-4 pr-2">
          <div
            role="group"
            aria-label="Study tools"
            className="inline-flex items-center gap-1 rounded-t-xl border border-b-0 border-default bg-surface px-2 py-1"
          >
            <button
              type="button"
              disabled={limited}
              onClick={() => setStudyTool(null)}
              aria-label={`${studyChipLabel(activeTool)} on. Remove`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B62D9] px-2 py-1 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <AppIcon name={studyChips.find((chip) => chip.tool === activeTool)?.icon ?? 'card'} className="size-3.5" />
              <span>{studyChipLabel(activeTool)}</span>
              <AppIcon name="close" className="size-3" />
            </button>
          </div>
        </div>
      ) : null}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        className="hidden"
        aria-label="Upload image to chat"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length) void addImageFiles(files)
        }}
      />
      <div
        onDragOver={(event) => {
          if (Array.from(event.dataTransfer.types).includes('Files')) event.preventDefault()
        }}
        onDrop={(event) => {
          const files = Array.from(event.dataTransfer.files ?? []).filter((f) => f.type.startsWith('image/'))
          if (files.length > 0) {
            event.preventDefault()
            void addImageFiles(files)
          }
        }}
      >
      <PromptInput id={promptId} value={draft} onValueChange={setDraft} onSubmit={(text) => send(text)} maxLength={MAX_PROMPT}
        onLongPaste={(text) => void attachPastedText(text)}
        onImageFiles={(files) => void addImageFiles(files)}
        allowEmpty={Boolean(activeTool) || hasReadyPaste || attachedImages.length > 0}
        canSubmit={Boolean(scope) && !limited && !hasAttachingPaste && (hasReadyPaste || attachedImages.length > 0 || canSendWithChip(activeTool, draft, MIN_PROMPT))}
        loading={Boolean(chat.active)} onStop={chat.active ? () => chat.stop(chat.active!) : undefined}
        placeholder={activeTool ? studyChips.find((chip) => chip.tool === activeTool)!.placeholder : attachedImages.length > 0 ? 'Describe what to do with this image, or press Enter…' : pastedFiles.length > 0 ? 'Ask about the attached text file, or press Enter…' : blockAttachments.length > 1 ? `Ask about these ${blockAttachments.length} visuals, or ask for changes…` : blockAttachments.length === 1 ? (blockAttachments[0].kind === 'figure' ? `Ask about "${blockAttachments[0].title}", or ask for changes…` : 'Ask about this diagram, or ask for changes…') : selections.length > 1 ? `Ask about these ${selections.length} passages, or ask for changes…` : selections.length === 1 ? 'Ask about the selected text, or ask for changes…' : mode.placeholder}
        actions={menu} onAction={(value) => {
          if (value === ADD_IMAGE_ACTION) {
            imageInputRef.current?.click()
            return
          }
          setMode(value)
        }} mentions={mentionMenu} onMention={(value) => {
          if (value === 'quiz') { setMentionConfirm('QUIZ'); return }
          if (value === 'flashcards') { setMentionConfirm('FLASHCARDS'); return }
          if (value === 'roadmap') { setStudyTool('ROADMAP'); return }
          setWebPick(value as WebMention)
        }}
        hint={draft || limited || !scope ? hint : undefined}
        header={chip || webChip || selections.length > 0 || blockAttachments.length > 0 || pastedFiles.length > 0 || attachedImages.length > 0 ? <div className="flex flex-col items-start gap-1.5 px-1">
          {attachedImages.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2" data-chat-image-previews="true">
              {attachedImages.map((img, idx) => (
                <div key={`${img.name ?? 'img'}-${idx}`} className="group relative overflow-hidden rounded-xl border border-default bg-surface p-1">
                  <img src={img.dataUrl} alt={img.name ?? 'Attached image'} className="h-14 w-14 rounded-lg object-cover" />
                  <button
                    type="button"
                    aria-label={`Remove ${img.name ?? 'image'}`}
                    onClick={() => setAttachedImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute right-0.5 top-0.5 inline-flex size-5 items-center justify-center rounded-full bg-foreground/80 text-canvas opacity-90 transition-opacity hover:opacity-100"
                  >
                    <AppIcon name="close" className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <PastedTextChips files={pastedFiles} onRemove={removePastedFile} />
          <AttachmentStack
            blockAttachments={blockAttachments}
            selections={selections}
            onRemoveBlock={removeBlockAttachment}
            onRemoveSelection={removeSelection}
            onClearAll={() => {
              clearBlockAttachment()
              clearSelection()
            }}
          />
          {chip ? <button type="button" onClick={() => setMode(null)} aria-label={`${chip.chip} on. Turn off`} className="group inline-flex min-h-11 items-center">
            <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-surface px-2.5 text-xs font-medium text-foreground transition-colors group-hover:bg-canvas">
              <AppIcon name={chip.icon} className="size-3.5 text-muted" />{chip.chip}<AppIcon name="close" className="size-3.5 text-muted" /></span></button> : null}
          {webChip ? <button type="button" onClick={() => setWebPick(null)} aria-label={`${webChip.label} on. Turn off`} className="group inline-flex min-h-11 items-center">
            <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-surface px-2.5 text-xs font-medium text-foreground transition-colors group-hover:bg-canvas">
              <AppIcon name={webChip.icon} className="size-3.5 text-muted" />{webChip.label}<AppIcon name="close" className="size-3.5 text-muted" /></span></button> : null}
        </div> : null}
        leadingAction={<><ScopeMenu choices={choices} value={scope} onChange={setPicked} /><WebOffToggle off={webPick === 'off'} onToggle={() => setWebPick((pick) => (pick === 'off' ? null : 'off'))} /></>} />
      </div>
    </div>
  </div>
}

export function ScopeMenu({ choices, value, onChange }: { choices: ScopeChoice[]; value: ScopeChoice | null; onChange: (kind: ScopeKind) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const listId = useId()
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false) }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); ref.current?.querySelector('button')?.focus() } }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey, true)
    const menu = ref.current
    ;(menu?.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? menu?.querySelector<HTMLButtonElement>('[role="menuitemradio"]'))?.focus()
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey, true) }
  }, [open])
  return <div ref={ref} className="relative min-w-0">
    <button type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((current) => !current)}
      aria-label={`Searching: ${value?.label ?? 'nothing chosen'}. Change`}
      className={`flex min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-xl px-2.5 text-sm transition-colors hover:bg-surface ${value ? 'text-muted' : 'font-medium text-foreground'}`}>
      <AppIcon name={value ? scopeIcon[value.kind] : 'search'} className="size-4 shrink-0" />
      <span className="min-w-0 truncate">{value?.label ?? 'Choose what to search'}</span>
      <AppIcon name="chevron" className={`size-3.5 shrink-0 transition-transform motion-reduce:transition-none ${open ? '-rotate-90' : 'rotate-90'}`} />
    </button>
    {open ? <div id={listId} role="menu" aria-label="Search in"
      onKeyDown={(event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        event.preventDefault()
        const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])]
        const index = items.indexOf(document.activeElement as HTMLButtonElement)
        items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
      }}
      className="absolute bottom-full left-0 z-30 mb-2 w-60 max-w-[calc(100vw-3rem)] origin-bottom-left animate-[menu-in_160ms_ease-out] rounded-xl gloss-panel p-1.5 motion-reduce:animate-none">
      <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-muted">Search in</p>
      {choices.map((choice) => <button key={choice.kind} type="button" role="menuitemradio" aria-checked={value?.kind === choice.kind} onClick={() => { onChange(choice.kind); setOpen(false) }}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-foreground outline-none transition-colors hover:bg-surface focus-visible:bg-surface">
        <AppIcon name={scopeIcon[choice.kind]} className="size-4 shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate">{choice.label}</span>
        {value?.kind === choice.kind ? <AppIcon name="check" className="size-4 shrink-0" /> : null}
      </button>)}
    </div> : null}
  </div>
}

/** Explicit "web off" for the next submission: sends `webSearch: false`, which never auto-enables. Untoggled, the request leaves web search to the server. */
export function WebOffToggle({ off, onToggle }: { off: boolean; onToggle: () => void }) {
  return <button type="button" onClick={onToggle} aria-pressed={off}
    aria-label={off ? 'Web search off for this question. Turn back to automatic' : 'Turn web search off for this question'}
    title={off ? 'Web search off for this question' : 'Turn web search off for this question'}
    className={`grid size-11 shrink-0 place-items-center rounded-xl transition-colors hover:bg-surface ${off ? 'bg-surface text-foreground' : 'text-muted hover:text-foreground'}`}>
    <AppIcon name="globe" className="size-4" />
  </button>
}

function Thread({ turns, scope, lookup, disabled, onSuggest, onRetry, onClarify, onRevealed, onApproval, onAnswer }: {
  turns: Turn[]; scope: ScopeChoice | null; lookup: Lookup; disabled: boolean
  onSuggest: (text: string, command: AiCommand) => void
  onRetry: (turn: AssistantTurn) => void
  onClarify: ReturnType<typeof useAssistantChat>['clarify']
  onRevealed: (id: string) => void
  onApproval: (turn: AssistantTurn, toolCallId: string, decision: 'approve' | 'reject') => void
  onAnswer: (turn: AssistantTurn, option: Pick<RunClarifyOption, 'option'>) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const last = turns.at(-1)
  const lastKey = last ? `${last.id}:${last.role === 'assistant' ? `${last.state}:${last.progress ?? ''}:${last.approvals?.length ?? 0}:${last.clarification ? 'choice' : ''}:${last.steps?.map((step) => step.state).join() ?? ''}:${last.artifacts?.length ?? 0}` : ''}` : ''
  // Follow the conversation while the reader is at the bottom; leave them alone if they scrolled up.
  useEffect(() => {
    const element = scroller.current
    if (!element || !(pinned.current || last?.role === 'user')) return
    element.scrollTo({ top: element.scrollHeight, behavior: reducedMotion() ? 'auto' : 'smooth' })
  }, [lastKey, last?.role])

  const status = last?.role === 'assistant' ? (last.approvals?.length ? 'The assistant is waiting for your OK.' : last.clarification ? 'The assistant needs you to choose.' : last.state === 'done' ? 'Answer ready.' : last.state === 'failed' ? last.error : last.state === 'clarify' ? 'The assistant needs you to choose.' : last.state === 'canceled' ? 'Stopped.' : last.progress) : ''

  const latestAssistantId = [...turns].reverse().find((turn) => turn.role === 'assistant')?.id ?? null

  return <div ref={scroller} onScroll={(event) => { const element = event.currentTarget; pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48 }}
    className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
    <p role="status" aria-live="polite" className="sr-only">{status}</p>
    {turns.length ? <ol className="space-y-6 px-4 py-5" aria-label="Conversation">
      {turns.map((turn) => <li key={turn.id} className="min-w-0">
        {turn.role === 'user' ? <UserBubble text={turn.text} quote={turn.quote} label={turn.command === 'practice' ? 'Quiz' : null} tool={turn.studyTool} images={turn.images} />
          : <AssistantReply turn={turn} isLatest={turn.id === latestAssistantId} lookup={lookup} onRetry={() => onRetry(turn)} onClarify={(option) => onClarify(turn, option)} onRevealed={() => onRevealed(turn.id)} onApproval={(toolCallId, decision) => onApproval(turn, toolCallId, decision)} onAnswer={(option) => onAnswer(turn, option)} />}
      </li>)}
    </ol> : <Welcome scope={scope} disabled={disabled} onSuggest={onSuggest} />}
  </div>
}

function Welcome({ scope, disabled, onSuggest }: { scope: ScopeChoice | null; disabled: boolean; onSuggest: (text: string, command: AiCommand) => void }) {
  return <div className="flex min-h-full flex-col items-center justify-center px-5 py-10 text-center">
    <AssistantSidebarMascot />
    <h3 className="mt-6 font-display text-[1.75rem] leading-tight tracking-[-0.02em] text-foreground">How can I help?</h3>
    <p className="mt-2 max-w-[18rem] text-sm leading-6 text-muted">{scope ? <>Answers come from <span className="font-medium text-foreground">{scope.label.toLowerCase()}</span>, with sources you can open.</> : 'Choose what to search below, then ask anything about it.'}</p>
    <ul className="mt-7 flex w-full max-w-[20rem] flex-col items-stretch gap-2.5">
      {suggestions(scope?.kind).map((item) => <li key={item.text}>
        <button type="button" disabled={disabled} onClick={() => onSuggest(item.text, item.command)}
          className="flex min-h-12 w-full items-center gap-3 rounded-full border border-default bg-raised py-1.5 pl-1.5 pr-4 text-left text-sm text-foreground transition-[border-color,background-color] hover:border-strong hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none">
          <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full ${item.badgeClass}`}><AppIcon name={item.icon} className="size-4" /></span>
          <span className="min-w-0 flex-1">{item.text}</span>
        </button>
      </li>)}
    </ul>
  </div>
}

function UserBubble({ text, quote, label, tool, images }: { text: string; quote?: string; label: string | null; tool?: StudyTool; images?: AiImageAttachment[] }) {
  const parsed = parseBlockAttachmentsPrompt(text)
  const attachments = parsed?.attachments ?? []
  const visibleText = parsed ? parsed.userText : text
  const quoteParts = quote ? quote.split('\n• ').filter(Boolean) : []
  return <div className="flex flex-col items-end gap-1.5">
    {tool ? <span className="inline-flex min-h-6 items-center gap-1.5 rounded-full bg-surface px-2.5 text-xs font-medium text-foreground"><AppIcon name={studyChips.find((chip) => chip.tool === tool)?.icon ?? 'card'} className="size-3.5 text-muted" />{studyChipLabel(tool)}</span> : null}
    {label ? <span className="inline-flex items-center gap-1 text-xs text-muted"><AppIcon name="edit" className="size-3" />{label}</span> : null}
    {quoteParts.length > 0 ? (
      <div className="flex max-w-[85%] flex-col items-end gap-1">
        {quoteParts.map((part, idx) => (
          <p key={idx} className="line-clamp-3 break-words border-r-2 border-strong pr-3 text-right text-sm leading-6 text-muted">{part}</p>
        ))}
      </div>
    ) : null}
    {images && images.length > 0 ? (
      <div className={`max-w-[85%] ${images.length > 1 ? 'grid grid-cols-2 gap-1.5' : ''}`}>
        {images.map((img, idx) => (
          <div key={`${img.name ?? 'img'}-${idx}`} className="overflow-hidden rounded-2xl border border-default bg-surface p-1.5">
            <img
              src={img.dataUrl}
              alt={img.name ?? 'Attached image'}
              className={`${images.length > 1 ? 'max-h-28' : 'max-h-44'} w-full rounded-xl bg-canvas object-contain`}
            />
          </div>
        ))}
      </div>
    ) : null}
    {attachments.length > 0 ? (
      <div className={`max-w-[85%] ${attachments.length > 1 ? 'grid grid-cols-2 gap-1.5' : ''}`}>
        {attachments.map((att) => (
          <div key={att.targetId} className="overflow-hidden rounded-2xl border border-default bg-surface p-1.5">
            {att.thumbnailDataUrl ? (
              <img
                src={att.thumbnailDataUrl}
                alt={att.title}
                className={`${attachments.length > 1 ? 'max-h-28' : 'max-h-40'} w-full rounded-xl bg-canvas object-contain`}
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
    {visibleText ? <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-surface px-4 py-2.5 text-[0.9375rem] leading-6 text-foreground">{visibleText}</p> : null}
  </div>
}

function Notice({ tone = 'muted', children, action }: { tone?: 'muted' | 'danger'; children: ReactNode; action?: ReactNode }) {
  return <div className={`rounded-xl border px-3.5 py-3 text-sm leading-6 ${tone === 'danger' ? 'border-danger bg-danger-surface text-danger' : 'border-default bg-surface text-muted'}`}>
    <p className="flex gap-2"><AppIcon name={tone === 'danger' ? 'alert' : 'search'} className="mt-1 size-4 shrink-0" /><span className="min-w-0">{children}</span></p>
    {action ? <div className="mt-2 flex flex-wrap gap-2 pl-6">{action}</div> : null}
  </div>
}

const smallButton = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-default bg-raised px-3 text-sm font-medium text-foreground transition-colors hover:border-strong hover:bg-surface'

/** What the assistant is doing (or did), one line per tool call: a spinner while it runs, then ✓ or ✕. */
function StepList({ steps }: { steps: ActivityStep[] }) {
  return <ol className="space-y-1.5" aria-label="Steps">
    {steps.map((step) => <li key={step.id} className="flex min-w-0 items-start gap-2.5 text-sm leading-6 animate-[citation-in_220ms_ease-out_both] motion-reduce:animate-none">
      <span aria-hidden="true" className="mt-1 grid size-4 shrink-0 place-items-center">
        {step.state === 'running' ? <span className="size-3 animate-spin rounded-full border-2 border-default border-t-foreground motion-reduce:animate-none" />
          : step.state === 'done' ? <AppIcon name="check" className="size-4 text-accent" strokeWidth={2} />
          : <AppIcon name="close" className="size-4 text-danger" strokeWidth={2} />}
      </span>
      <span className={`min-w-0 ${step.state === 'running' ? 'text-foreground' : step.state === 'done' ? 'text-muted' : 'text-danger'}`}>
        {step.label}{step.state === 'running' ? '…' : ''}{step.detail ? <span className="text-subtle"> · {step.detail}</span> : null}
        <span className="sr-only">{step.state === 'running' ? ' (in progress)' : step.state === 'done' ? ' (done)' : ' (didn’t work)'}</span>
      </span>
    </li>)}
  </ol>
}

/** A finished reply keeps its steps folded away under the answer's header. */
function StepsDisclosure({ steps }: { steps: ActivityStep[] }) {
  if (!steps.length) return null
  const failed = steps.filter((step) => step.state === 'failed' && !webSearchBusy([step])).length
  const label = failed ? `Thought process · ${failed} didn’t work` : 'Thought process'
  return <details className="group">
    <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
      <span>{label}</span>
      <AppIcon name="chevron" className="size-3.5 rotate-90 transition-transform duration-200 group-open:-rotate-90 motion-reduce:transition-none" />
    </summary>
    <div className="pb-2 pl-1 pt-1"><StepList steps={steps} /></div>
  </details>
}

function AssistantReply(props: { turn: AssistantTurn; isLatest: boolean; lookup: Lookup; onRetry: () => void; onClarify: (option: NonNullable<AssistantTurn['options']>[number]) => void; onRevealed: () => void; onApproval: (toolCallId: string, decision: 'approve' | 'reject') => void; onAnswer: (option: Pick<RunClarifyOption, 'option'>) => void }) {
  const { turn, isLatest } = props
  const live = turn.state === 'sending' || turn.state === 'running'
  const activeStep = live ? [...(turn.steps ?? [])].reverse().find((step) => step.state === 'running') : undefined
  const mood: ReplyMascotMood =
    turn.state === 'failed' || turn.state === 'canceled'
      ? 'error'
      : live
        ? activeStep && (activeStep.tool === 'web_search' || activeStep.tool === 'paper_search')
          ? 'searching'
          : 'working'
        : 'happy'
  const thinkingLabel = activeStep ? `${activeStep.label}…` : (turn.progress ?? 'Thinking…')
  const showHeader = isLatest || (live && !turn.clarification) || (!live && Boolean(turn.steps?.length))

  return <div className="space-y-2">
    {showHeader ? (
      <div className="flex min-h-8 items-start gap-2.5">
        {isLatest ? <div className="mt-0.5 shrink-0"><AssistantReplyMascot mood={mood} /></div> : null}
        {live && !turn.clarification ? (
          <div className="flex min-h-8 items-center">
            <ThinkingStatus label={thinkingLabel} />
          </div>
        ) : !live && turn.steps?.length ? (
          <StepsDisclosure steps={turn.steps} />
        ) : null}
      </div>
    ) : null}
    <ReplyBody {...props} />
    <StudyCards artifacts={turn.artifacts} />
  </div>
}

function ReplyBody({ turn, lookup, onRetry, onClarify, onRevealed, onApproval, onAnswer }: { turn: AssistantTurn; lookup: Lookup; onRetry: () => void; onClarify: (option: NonNullable<AssistantTurn['options']>[number]) => void; onRevealed: () => void; onApproval: (toolCallId: string, decision: 'approve' | 'reject') => void; onAnswer: (option: Pick<RunClarifyOption, 'option'>) => void }) {
  if (turn.state === 'sending' || turn.state === 'running') return <div className="space-y-3">
    {turn.approvals?.map((approval) => <ApprovalCard key={approval.toolCallId} approval={approval} busy={turn.deciding === approval.toolCallId} disabled={Boolean(turn.deciding)} onDecide={(decision) => onApproval(approval.toolCallId, decision)} />)}
    {turn.approvalError ? <p role="alert" className="text-sm text-danger">{turn.approvalError}</p> : null}
    {turn.clarification ? <ClarifyCard turn={turn} onAnswer={onAnswer} /> : null}
    {turn.clarifyError && turn.clarification ? <p role="alert" className="text-sm text-danger">{turn.clarifyError}</p> : null}
  </div>
  if (turn.state === 'clarify') return <div className="space-y-2.5">
    <p className="text-sm text-foreground">Did you want…</p>
    <div className="flex flex-col items-start gap-2">{turn.options?.map((option) => <button key={option.command} type="button" onClick={() => onClarify(option)} className={smallButton}>{option.description}</button>)}</div>
  </div>
  if (turn.state === 'failed') return <div className="space-y-3">
    <Notice tone="danger" action={canRetry(turn.failureCode) ? <button type="button" onClick={onRetry} className={smallButton}><AppIcon name="restore" className="size-4" />Try again</button> : null}>{turn.error ?? 'Something went wrong.'}</Notice>
    <LiveSources turn={turn} lookup={lookup} />
  </div>
  if (turn.state === 'canceled') return <div className="space-y-3">
    <Notice action={<button type="button" onClick={onRetry} className={smallButton}><AppIcon name="restore" className="size-4" />Ask again</button>}>Stopped.</Notice>
    <LiveSources turn={turn} lookup={lookup} />
  </div>
  if (isGroundedAnswer(turn.job)) return <GroundedReply turn={turn} result={turn.job.result} lookup={lookup} onRetry={onRetry} onRevealed={onRevealed} />
  if (isNoteAssist(turn.job)) return <div className="space-y-3">
    <GroundedReply turn={turn} result={turn.job.result} lookup={lookup} onRetry={onRetry} onRevealed={onRevealed} />
    {editsNotStored(turn.job.result.proposalIds, turn.steps) ? <Notice tone="danger" action={<button type="button" onClick={onRetry} className={smallButton}><AppIcon name="restore" className="size-4" />Try again</button>}>
      The assistant couldn’t turn this into a suggested edit, so nothing in your note changed.
    </Notice> : null}
    {turn.job.result.proposalIds.length && turn.request.scope.scope.noteId ? <SuggestionsLink noteId={turn.request.scope.scope.noteId} proposalIds={turn.job.result.proposalIds} lookup={lookup} /> : null}
  </div>
  if (isPracticeQuestions(turn.job)) return <PracticeReply turn={turn} lookup={lookup} onRetry={onRetry} />
  return <Notice>This answer can’t be shown here yet.</Notice>
}

function notFound(turn: AssistantTurn, onRetry: () => void) {
  return <Notice action={<button type="button" onClick={onRetry} className={smallButton}><AppIcon name="restore" className="size-4" />Ask again</button>}>
    Your material doesn’t cover this. Add sources to {turn.request.scope.kind === 'NOTE' ? 'this note' : turn.request.scope.kind === 'SPACE' ? 'this Space' : 'your Library'}, or search somewhere wider.
  </Notice>
}

function toItem({ ref, citation, passage }: ResolvedCitation, { notes, sources, target, space, onSaveWebSource }: Lookup): CitationItem {
  const kind = citationKind(citation, passage)
  const saveLabel = space ? 'Add to Space' : 'Add to Library'
  if (kind === 'paper' && citation?.paper) {
    const links = citationLinks(citation, passage)
    const paperTitle = citation.title ?? 'Research paper'
    const saveUrl = links.pdfUrl ?? links.href
    return {
      id: ref,
      title: paperTitle,
      detail: paperByline(citation.paper),
      meta: paperIds(citation.paper),
      icon: 'paper',
      ...(links.href ? { href: links.href } : {}),
      ...(links.pdfUrl ? { pdfUrl: links.pdfUrl } : {}),
      ...(saveUrl && onSaveWebSource
        ? { saveLabel: links.pdfUrl ? (space ? 'Index PDF in Space' : 'Index PDF') : saveLabel, onSaveToLibrary: () => onSaveWebSource(saveUrl, paperTitle) }
        : {}),
    }
  }
  if (kind === 'web' && citation?.url) {
    const domain = extractPublicHost(citation.url)?.replace(/^www\./, '')
    const webTitle = citation.title ?? domain ?? citation.url
    return {
      id: ref,
      title: webTitle,
      detail: domain ?? undefined,
      icon: 'globe',
      href: citation.url,
      ...(onSaveWebSource ? { saveLabel, onSaveToLibrary: () => onSaveWebSource(citation.url!, webTitle) } : {}),
    }
  }
  const sourceId = passage?.sourceId ?? citation?.sourceId ?? null
  const noteId = passage?.noteId ?? citation?.noteId ?? null
  const source = sourceId ? sources.find((item) => item.id === sourceId) : undefined
  const note = noteId ? notes.find((item) => item.id === noteId) : undefined
  const where = locatorLabel(passage ?? citation ?? { page: null, startMs: null }, passage?.headingPath)
  return {
    id: ref,
    title: source?.title ?? (note ? note.title || 'Untitled note' : sourceId ? 'Library source' : noteId ? 'Note' : 'Your material'),
    detail: where ?? undefined,
    icon: source ? sourceKindMeta(source.kind).icon : 'document',
    onOpen: sourceId ? () => target.openSource(sourceId) : noteId ? () => target.openNote(noteId) : undefined,
  }
}

/** Web results gathered so far, through the same rows as the final list. Stays closed until opened. */
function LiveSources({ turn, lookup }: { turn: AssistantTurn; lookup: Lookup }) {
  if (!turn.webSources?.length) return null
  const items = turn.webSources.map((citation, index) => toItem({ ref: citation.ref, index: index + 1, citation }, lookup))
  return <Citations citations={items} idPrefix={`live-${turn.id}`} />
}

/** Inline Markdown nodes: text, emphasis, code, math and citation markers. */
function Inline({ nodes, idPrefix, onCite }: { nodes: InlineNode[]; idPrefix: string; onCite: (ref: string) => void }) {
  return <>{nodes.map((node, index) => node.kind === 'text' ? <span key={index}>{node.text}</span>
    : node.kind === 'code' ? <code key={index} className="break-words rounded bg-surface px-1 py-0.5 font-mono text-[0.85em] [box-decoration-break:clone]">{node.text}</code>
    : node.kind === 'math' ? <TeX key={index} tex={node.tex} />
    : node.kind === 'strong' ? <strong key={index} className="font-semibold"><Inline nodes={node.children} idPrefix={idPrefix} onCite={onCite} /></strong>
    : node.kind === 'em' ? <em key={index}><Inline nodes={node.children} idPrefix={idPrefix} onCite={onCite} /></em>
    : <Citation key={index} citationId={node.ref} index={node.index} idPrefix={idPrefix} onSelect={onCite} />)}</>
}

/**
 * LaTeX from the answer, typeset by KaTeX. KaTeX escapes its input and `trust` stays off (no links,
 * classes or raw HTML), so its markup is safe to insert; bad TeX shows as red source, never throws.
 */
function TeX({ tex, display = false }: { tex: string; display?: boolean }) {
  const html = useMemo(() => katex.renderToString(tex, { throwOnError: false, displayMode: display, output: 'htmlAndMathml' }), [tex, display])
  if (display) {
    // eslint-disable-next-line incantly/no-raw-html-injection -- KaTeX renderToString output with trust: false
    return <div className="overflow-x-auto py-1" dangerouslySetInnerHTML={{ __html: html }} />
  }
  // eslint-disable-next-line incantly/no-raw-html-injection -- KaTeX renderToString output with trust: false
  return <span dangerouslySetInnerHTML={{ __html: html }} />
}

const headingClass = { 1: 'font-display text-lg leading-snug', 2: 'font-display text-base leading-snug', 3: 'text-[0.9375rem] font-semibold' } as const
const tableAlignClass = { left: 'text-left', center: 'text-center', right: 'text-right' } as const

/** Renders an answer's Markdown as React elements (never HTML): model text stays untrusted text. */
export function AnswerText({ segments, idPrefix, onCite, streaming = false }: { segments: AnswerSegment[]; idPrefix: string; onCite: (ref: string) => void; streaming?: boolean }) {
  const blocks = useMemo(() => answerBlocks(segments), [segments])
  return <div className="space-y-3">{blocks.map((block, index) => {
    if (block.kind === 'heading') { const Heading = block.level === 1 ? 'h4' : 'h5'; return <Heading key={index} className={`text-foreground ${headingClass[block.level]} ${index ? 'pt-1' : ''}`}><Inline nodes={block.content} idPrefix={idPrefix} onCite={onCite} /></Heading> }
    if (block.kind === 'math') return <TeX key={index} tex={block.tex} display />
    if (block.kind === 'code') {
      if (block.language === 'mermaid') {
        return <MermaidDiagram key={index} code={block.text} streaming={streaming} compact />
      }
      return <pre key={index} className="overflow-x-auto rounded-xl border border-default bg-surface p-3 text-[0.8125rem] leading-6"><code className="font-mono">{block.text}</code></pre>
    }
    if (block.kind === 'table') return <div key={index} role="region" aria-label="Table" tabIndex={0} className="overflow-x-auto rounded-xl border border-default">
      <table className="w-full border-collapse text-[0.8125rem] leading-6">
        <thead><tr className="bg-surface">{block.header.map((cell, cellIndex) => <th key={cellIndex} scope="col" className={`border-b border-default px-3 py-2 font-semibold text-foreground ${tableAlignClass[block.align[cellIndex]]}`}><Inline nodes={cell} idPrefix={idPrefix} onCite={onCite} /></th>)}</tr></thead>
        <tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex} className={`px-3 py-2 text-foreground ${tableAlignClass[block.align[cellIndex]]} ${rowIndex ? 'border-t border-default' : ''}`}><Inline nodes={cell} idPrefix={idPrefix} onCite={onCite} /></td>)}</tr>)}</tbody>
      </table>
    </div>
    if (block.kind === 'list') {
      const List = block.ordered ? 'ol' : 'ul'
      return <List key={index} className={`space-y-1.5 pl-5 ${block.ordered ? 'list-decimal' : 'list-disc'} marker:text-muted`}>{block.items.map((item, itemIndex) => <li key={itemIndex} className="pl-1"><Inline nodes={item} idPrefix={idPrefix} onCite={onCite} /></li>)}</List>
    }
    return <p key={index} className="whitespace-pre-line"><Inline nodes={block.content} idPrefix={idPrefix} onCite={onCite} /></p>
  })}</div>
}

/** Opens the sources list, briefly highlights the cited row, and moves focus once no longer inert. */
function useCiteFocus(idPrefix: string) {
  const [open, setOpen] = useState(false)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  function cite(ref: string) {
    setOpen(true)
    setHighlightedId(ref)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setHighlightedId(null), 1800)
    // The next frame runs after React has committed the open (and removed `inert`).
    requestAnimationFrame(() => {
      const element = document.getElementById(citationTargetId(idPrefix, ref))
      element?.focus({ preventScroll: true })
      element?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
    })
  }
  return { open, setOpen, highlightedId, cite }
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const CHARS_PER_SECOND = 420
const MAX_REVEAL_MS = 1800

/**
 * The answer arrives whole (the backend has no token stream yet), so it is revealed progressively,
 * capped at ~2 s and skipped for reduced motion or when restoring an answer already shown.
 */
function useReveal(total: number, skip: boolean, onDone: () => void) {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)')
  const instant = skip || reduce
  const [chars, setChars] = useState(0)
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => {
    if (instant) { if (!skip) done.current(); return }
    const rate = Math.max(CHARS_PER_SECOND, (total / MAX_REVEAL_MS) * 1000)
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const next = Math.min(total, Math.ceil(((now - start) / 1000) * rate))
      setChars(next)
      if (next < total) frame = requestAnimationFrame(tick)
      else done.current()
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [total, instant, skip])
  return instant ? total : chars
}

/** A cited answer: the grounded answer, or the note assistant's reply (which has no sufficiency). */
type CitedResult = { answer: string; citations: AnswerCitation[]; sufficiency?: GroundedAnswer['sufficiency'] }

/** An action the assistant wants to take, with the server's own preview of it. Never approved for the user. */
function ApprovalCard({ approval, busy, disabled, onDecide }: { approval: PendingApproval; busy: boolean; disabled: boolean; onDecide: (decision: 'approve' | 'reject') => void }) {
  const expires = approval.expiresAt ? resetTime(approval.expiresAt) : null
  return <div role="group" aria-label="The assistant asks for your OK" className="rounded-xl border border-strong bg-raised p-3.5">
    <p className="flex items-center gap-2 text-xs font-medium text-muted"><AppIcon name="alert" className="size-3.5" />Needs your OK{expires ? ` · until ${expires}` : ''}</p>
    <p className="mt-1.5 text-[0.9375rem] font-medium text-foreground">{approval.preview.title}</p>
    {approval.preview.changes.length ? <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm leading-6 text-muted marker:text-subtle">{approval.preview.changes.map((change, index) => <li key={index}>{change}</li>)}</ul> : null}
    <div className="mt-3 flex flex-wrap justify-end gap-2">
      <button type="button" disabled={disabled} onClick={() => onDecide('reject')} className={smallButton}>Don’t allow</button>
      <button type="button" disabled={disabled} onClick={() => onDecide('approve')} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-button px-3 text-sm font-medium text-inverse transition-colors hover:bg-button-hover disabled:opacity-50">{busy ? 'Sending…' : 'Allow'}</button>
    </div>
  </div>
}

const clarifyIcon: Record<RunClarifyOption['option'], IconName> = { answer_in_chat: 'quote', edit_note: 'edit' }

/**
 * The run's waiting choice, inline in the thread (never a modal): one stacked button per server
 * option. One pick disables the card and the same run resumes; Stop in the composer below
 * dismisses it. Server labels render as text; descriptions stay off for a compact card.
 */
function ClarifyCard({ turn, onAnswer }: { turn: AssistantTurn; onAnswer: (option: Pick<RunClarifyOption, 'option'>) => void }) {
  const clarification = turn.clarification!
  const busy = turn.clarifying !== undefined
  const group = useRef<HTMLDivElement>(null)
  const expires = resetTime(clarification.expiresAt)
  // Focus lands on the first choice so keyboard users can answer straight away.
  useEffect(() => { group.current?.querySelector<HTMLButtonElement>('[data-choice]')?.focus() }, [])
  return <div ref={group} role="group" aria-label="Just to check" aria-busy={busy}
    onKeyDown={(event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return
      event.preventDefault()
      const items = [...(group.current?.querySelectorAll<HTMLButtonElement>('[data-choice]') ?? [])]
      if (!items.length) return
      const index = items.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'ArrowDown' ? (index + 1) % items.length : event.key === 'ArrowUp' ? (index - 1 + items.length) % items.length : event.key === 'Home' ? 0 : items.length - 1
      items[next]?.focus()
    }}
    className="rounded-xl border border-strong bg-raised p-3.5">
    <p className="flex items-center gap-2 text-xs font-medium text-muted"><AppIcon name="sparkles" className="size-3.5 text-button" />Just to check{expires ? ` · until ${expires}` : ''}</p>
    <p className="mt-1.5 text-sm leading-6 text-foreground">{clarification.kind === 'FIGURE_TARGET' ? 'Which figure did you mean?' : 'This could be a few different things — which did you mean?'}</p>
    <p role="status" aria-live="polite" className="sr-only">{busy ? 'Sending your choice…' : ''}</p>
    <div className="mt-2.5 flex flex-col items-stretch gap-2">
      {clarification.options.map((option) => {
        const picked = turn.clarifying === clarifyKey(option)
        return <button key={clarifyKey(option)} type="button" data-choice disabled={busy} onClick={() => onAnswer(option)}
          aria-label={picked ? `${option.label}, sending` : option.label}
          className={`${smallButton} w-full justify-start focus-visible:border-button ${picked ? 'border-button' : ''}`}>
          {picked
            ? <span aria-hidden="true" className="size-4 shrink-0 animate-spin rounded-full border-2 border-default border-t-button motion-reduce:animate-none" />
            : <AppIcon name={clarifyIcon[option.option]} className="size-4 shrink-0 text-button" />}
          <span className="min-w-0 flex-1 truncate text-left">{option.label}</span>
        </button>
      })}
    </div>
    {turn.clarifyError && turn.clarifyPick && !busy ? <div className="mt-2.5 flex flex-wrap gap-2">
      <button type="button" onClick={() => onAnswer(turn.clarifyPick!)} className={smallButton}><AppIcon name="restore" className="size-4" />Try again</button>
    </div> : null}
    <p className="mt-2.5 text-xs leading-5 text-subtle">Pick one to continue, or Stop below to dismiss.</p>
  </div>
}

/** "2 suggested changes in the note", with a way to jump to the first one still open. */
function SuggestionsLink({ noteId, proposalIds, lookup }: { noteId: string; proposalIds: string[]; lookup: Lookup }) {
  const canEdit = lookup.canEditNote ? lookup.canEditNote(noteId) : true
  const proposals = useNoteProposalsQuery(noteId, canEdit)
  if (!canEdit) return null
  const open = (proposals.data ?? []).filter((proposal) => proposalIds.includes(proposal.id)).flatMap((proposal) => proposal.changes.filter((change) => change.state === null))
  const first = open.map(suggestionBlockId).find(Boolean)
  return <div className="flex items-center gap-3 rounded-xl border border-default bg-surface p-2 pl-3">
    <AppIcon name="sparkles" className="size-4 shrink-0 text-accent" />
    <p className="min-w-0 flex-1 text-sm text-foreground">{proposals.isPending ? 'Suggested changes in the note' : open.length ? `${suggestionCountLabel(open.length)} in the note` : 'Suggestions reviewed'}</p>
    {first ? <button type="button" onClick={() => lookup.target.openNote(noteId, { blockId: first, endBlockId: first })} className={smallButton}>Review</button> : null}
  </div>
}

function AddToNoteButton({ noteId, markdown }: { noteId: string; markdown: string }) {
  const client = useQueryClient()
  const [state, setState] = useState<'idle' | 'saving' | 'added' | 'error'>('idle')

  async function add() {
    if (state === 'saving' || state === 'added') return
    setState('saving')
    try {
      const firstLine = markdown.split('\n').find((l) => l.trim().length > 0)?.replace(/^#+\s*/, '').trim() ?? ''
      const summary = firstLine ? `Add: ${firstLine.slice(0, 60)}` : 'Add suggested notes'
      await proposalsApi.create(noteId, { markdown, summary })
      void client.invalidateQueries({ queryKey: ['note-proposals'] })
      setState('added')
    } catch {
      setState('error')
    }
  }

  return (
    <button
      type="button"
      onClick={() => void add()}
      disabled={state === 'saving' || state === 'added'}
      title={state === 'added' ? 'Opened as an Accept / Decline suggestion in your note' : 'Propose adding this to your note (Accept / Decline)'}
      className={`ml-1 inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
        state === 'added'
          ? 'border-accent/30 bg-accent/10 text-accent'
          : state === 'error'
            ? 'border-danger/40 bg-danger-surface text-danger hover:bg-danger-surface/80'
            : 'border-default bg-surface text-foreground hover:bg-raised'
      }`}
    >
      <AppIcon name={state === 'added' ? 'check' : 'plus'} className="size-3.5" />
      <span>
        {state === 'saving' ? 'Adding…' : state === 'added' ? 'Suggested in note' : state === 'error' ? 'Retry add' : 'Add to note'}
      </span>
    </button>
  )
}

function GroundedReply({ turn, result, lookup, onRetry, onRevealed }: { turn: AssistantTurn; result: CitedResult; lookup: Lookup; onRetry: () => void; onRevealed: () => void }) {
  const idPrefix = `answer-${turn.id}`
  const { segments, order } = useMemo(() => segmentAnswer(result?.answer ?? '', new Set(result?.citations.map((item: AnswerCitation) => item.ref))), [result])
  const total = textLength(segments)
  const chars = useReveal(total, Boolean(turn.revealed), onRevealed)
  const cite = useCiteFocus(idPrefix)
  if (result.sufficiency === 'NOT_FOUND') return notFound(turn, onRetry)
  const merged = mergeWebSources(order, result.citations, turn.webSources)
  const items = resolveCitations(merged.order, merged.citations, turn.passages).map((item) => toItem(item, lookup))
  const plain = segments.map((segment) => (segment.kind === 'text' ? segment.text : '')).join('').trim()
  const noteId = turn.request.scope.scope.noteId ?? null
  const alreadyProposed = isNoteAssist(turn.job) && turn.job.result.proposalIds.length > 0
  const canEditTarget = noteId ? (lookup.canEditNote ? lookup.canEditNote(noteId) : true) : false
  const canAddToNote = Boolean(noteId) && canEditTarget && !alreadyProposed && plain.length > 0
  return <div className="space-y-2">
    {result.sufficiency === 'PARTIAL' ? <p className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs text-muted"><AppIcon name="alert" className="size-3.5" />Only partly covered by your material</p> : null}
    {webSearchBusy(turn.steps) ? <Notice>{WEB_BUSY_MESSAGE}</Notice> : null}
    <StreamingResponse
      status={chars < total ? 'streaming' : 'complete'}
      announce={false}
      copyText={plain}
      onRetry={onRetry}
      extraActions={
        canAddToNote && noteId ? <AddToNoteButton noteId={noteId} markdown={plain} /> : undefined
      }
      sources={items}
      sourceIdPrefix={idPrefix}
      sourcesOpen={cite.open}
      onSourcesOpenChange={cite.setOpen}
      highlightedSourceId={cite.highlightedId}
    >
      <AnswerText segments={revealSegments(segments, chars)} idPrefix={idPrefix} onCite={cite.cite} streaming={status === 'streaming'} />
    </StreamingResponse>
  </div>
}

function PracticeReply({ turn, lookup, onRetry }: { turn: AssistantTurn; lookup: Lookup; onRetry: () => void }) {
  const result = isPracticeQuestions(turn.job) ? turn.job.result : null
  const idPrefix = `practice-${turn.id}`
  const parsed = useMemo(() => {
    const order: string[] = []
    const questions = (result?.questions ?? []).map((question) => {
      const known = new Set(question.citations.map((item) => item.ref))
      return { question: question.question, answer: segmentAnswer(question.answer, known, order).segments }
    })
    return { questions, order, citations: (result?.questions ?? []).flatMap((question) => question.citations) }
  }, [result])
  const cite = useCiteFocus(idPrefix)
  if (!result) return null
  if (result.sufficiency === 'NOT_FOUND' || !parsed.questions.length) return notFound(turn, onRetry)
  const merged = mergeWebSources(parsed.order, parsed.citations, turn.webSources)
  const items = resolveCitations(merged.order, merged.citations, turn.passages).map((item) => toItem(item, lookup))
  const copy = parsed.questions.map((item, index) => `${index + 1}. ${item.question}`).join('\n')
  return <StreamingResponse status="complete" announce={false} copyText={copy} onRetry={onRetry} sources={items} sourceIdPrefix={idPrefix} sourcesOpen={cite.open} onSourcesOpenChange={cite.setOpen} highlightedSourceId={cite.highlightedId}>
    <p className="mb-3 text-sm text-muted">{parsed.questions.length} practice {parsed.questions.length === 1 ? 'question' : 'questions'}. Answer in your head, then check.</p>
    <ol className="space-y-2.5">
      {parsed.questions.map((item, index) => <li key={index} className="animate-[citation-in_220ms_ease-out_both] rounded-xl border border-default p-3.5 motion-reduce:animate-none" style={{ animationDelay: `${index * 60}ms` }}>
        <p className="flex gap-2.5 font-medium"><span className="shrink-0 text-muted tabular-nums">{index + 1}.</span><span className="min-w-0 whitespace-pre-wrap">{item.question}</span></p>
        <details className="group mt-2 pl-6">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-medium text-muted transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
            <AppIcon name="chevron" className="size-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none" />Show answer
          </summary>
          <div className="mt-1 text-[0.9375rem]"><AnswerText segments={item.answer} idPrefix={idPrefix} onCite={cite.cite} /></div>
        </details>
      </li>)}
    </ol>
  </StreamingResponse>
}
