import { apiFetch } from './client'

export type NoteChatVisibility = 'PRIVATE' | 'SHARED'

export type NoteChatSplitStatus = 'NONE' | 'PENDING' | 'ACCEPTED'

export interface NoteChatAccess {
  isOwner: boolean
  canRead: boolean
  canEdit: boolean
  canViewSharedChat: boolean
  hasSharedCollaborators?: boolean
  aiChatHostSharePct: number
  proposedHostSharePct?: number
  splitStatus?: NoteChatSplitStatus
  chatAccessSince: string | null
  ownerUserId: string
}

export interface NoteChatSender {
  id: string
  name: string
  avatarUrl: string | null
}

export interface NoteChatThread {
  id: string
  noteId: string
  visibility: NoteChatVisibility
  title: string
  createdByUserId: string
  activeJobId: string | null
  createdAt: string
  updatedAt: string
}

export interface NoteChatQueueItem {
  id: string
  threadId: string
  prompt: string
  studyTool: string | null
  seq: number
  sender: NoteChatSender | null
  createdAt: string
}

export interface NoteChatTurn {
  jobId: string
  threadId: string
  prompt: string
  status: string
  result: unknown
  failureCode: string | null
  sender: NoteChatSender | null
  hostSpendSharePct: number
  createdAt: string
  completedAt: string | null
}

const enc = (value: string) => encodeURIComponent(value)

export const noteChatApi = {
  async listThreads(noteId: string, signal?: AbortSignal) {
    return (
      await apiFetch<{ access: NoteChatAccess; threads: NoteChatThread[] }>(
        `/v1/notes/${enc(noteId)}/chats`,
        { signal },
      )
    ).data
  },

  async createThread(
    noteId: string,
    body: { visibility: NoteChatVisibility; title?: string },
  ) {
    return (
      await apiFetch<NoteChatThread>(`/v1/notes/${enc(noteId)}/chats`, {
        method: 'POST',
        body,
      })
    ).data
  },

  async listMessages(noteId: string, threadId: string, signal?: AbortSignal) {
    return (
      await apiFetch<{
        thread: NoteChatThread
        turns: NoteChatTurn[]
        queue: NoteChatQueueItem[]
      }>(`/v1/notes/${enc(noteId)}/chats/${enc(threadId)}/messages`, { signal })
    ).data
  },

  async enqueueMessage(
    noteId: string,
    threadId: string,
    body: { prompt: string; studyTool?: string | null },
  ) {
    return (
      await apiFetch<
        | { mode: 'IMMEDIATE'; queue: NoteChatQueueItem[] }
        | { mode: 'QUEUED'; item: NoteChatQueueItem; queue: NoteChatQueueItem[] }
      >(`/v1/notes/${enc(noteId)}/chats/${enc(threadId)}/queue`, {
        method: 'POST',
        body,
      })
    ).data
  },

  async claimNextQueueItem(noteId: string, threadId: string) {
    return (
      await apiFetch<{ item: NoteChatQueueItem | null; queue: NoteChatQueueItem[] }>(
        `/v1/notes/${enc(noteId)}/chats/${enc(threadId)}/queue/claim-next`,
        { method: 'POST' },
      )
    ).data
  },

  async cancelQueueItem(noteId: string, threadId: string, itemId: string) {
    return (
      await apiFetch<{ queue: NoteChatQueueItem[] }>(
        `/v1/notes/${enc(noteId)}/chats/${enc(threadId)}/queue/${enc(itemId)}`,
        { method: 'DELETE' },
      )
    ).data
  },

  async stopActiveTurn(noteId: string, threadId: string, jobId: string) {
    return (
      await apiFetch<{ stopped: true; queue: NoteChatQueueItem[] }>(
        `/v1/notes/${enc(noteId)}/chats/${enc(threadId)}/turns/${enc(jobId)}/stop`,
        { method: 'POST' },
      )
    ).data
  },

  async steerActiveTurn(
    noteId: string,
    threadId: string,
    body: { jobId: string; instruction: string },
  ) {
    return (
      await apiFetch<{ steered: true }>(
        `/v1/notes/${enc(noteId)}/chats/${enc(threadId)}/steer`,
        { method: 'POST', body },
      )
    ).data
  },

  async attachTurn(
    noteId: string,
    threadId: string,
    body: { jobId: string; prompt: string },
  ) {
    return (
      await apiFetch<NoteChatTurn>(
        `/v1/notes/${enc(noteId)}/chats/${enc(threadId)}/turns`,
        { method: 'POST', body },
      )
    ).data
  },

  async broadcastProgress(
    noteId: string,
    threadId: string,
    body: { jobId: string; progress?: string; partialAnswer?: string },
  ) {
    return (
      await apiFetch<{ ok: true }>(
        `/v1/notes/${enc(noteId)}/chats/${enc(threadId)}/progress`,
        { method: 'POST', body },
      )
    ).data
  },

  async completeTurn(noteId: string, threadId: string, jobId: string) {
    return (
      await apiFetch<NoteChatTurn>(
        `/v1/notes/${enc(noteId)}/chats/${enc(threadId)}/turns/${enc(jobId)}/complete`,
        { method: 'POST' },
      )
    ).data
  },

  async respondToSpendSplit(noteId: string, accept: boolean) {
    return (
      await apiFetch<{ access: NoteChatAccess }>(
        `/v1/notes/${enc(noteId)}/chats/split/respond`,
        { method: 'POST', body: { accept } },
      )
    ).data
  },

  async archiveThread(noteId: string, threadId: string) {
    return (
      await apiFetch<{ archived: true }>(
        `/v1/notes/${enc(noteId)}/chats/${enc(threadId)}`,
        { method: 'DELETE' },
      )
    ).data
  },
}
