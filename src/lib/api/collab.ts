import { apiFetch } from './client'

export type CollabRole = 'EDITOR' | 'COMMENTER' | 'VIEWER'

export interface CollabTokenResponse {
  token: string
  wsUrl: string
  room: string
  role: CollabRole
  expiresAt: string
}

export interface PostgresCommentReaction {
  emoji: string
  userId: string
}

export interface PostgresComment {
  id: string
  threadId: string
  noteId: string
  authorUserId: string
  body: {
    paragraphs: Array<
      Array<
        | { type: 'text'; text: string; bold?: boolean; italic?: boolean; code?: boolean }
        | { type: 'mention'; userId: string }
        | { type: 'link'; url: string; text?: string }
      >
    >
  }
  mentionedUserIds: string[]
  createdAt: string
  editedAt: string | null
  reactions: PostgresCommentReaction[]
}

export interface PostgresCommentThread {
  id: string
  noteId: string
  anchorBlockId: string | null
  anchorQuote: string | null
  resolved: boolean
  resolvedByUserId: string | null
  resolvedAt: string | null
  createdByUserId: string
  createdAt: string
  updatedAt: string
  comments: PostgresComment[]
}

export const collabApi = {
  async issueToken(
    body: { noteId?: string; scope?: 'note' | 'inbox' },
    signal?: AbortSignal,
  ): Promise<CollabTokenResponse> {
    const res = await apiFetch<CollabTokenResponse>('/v1/collab/token', {
      method: 'POST',
      body,
      signal,
    })
    return res.data
  },

  async listComments(
    noteId: string,
    signal?: AbortSignal,
  ): Promise<{ threads: PostgresCommentThread[] }> {
    const res = await apiFetch<{ threads: PostgresCommentThread[] }>(
      `/v1/notes/${encodeURIComponent(noteId)}/comments`,
      { signal },
    )
    return res.data
  },

  async resolveThread(
    noteId: string,
    threadId: string,
    resolved: boolean,
  ): Promise<{ thread: PostgresCommentThread }> {
    const res = await apiFetch<{ thread: PostgresCommentThread }>(
      `/v1/notes/${encodeURIComponent(noteId)}/comments/threads/${encodeURIComponent(threadId)}`,
      {
        method: 'PATCH',
        body: { resolved },
      },
    )
    return res.data
  },

  async addReaction(noteId: string, commentId: string, emoji: string): Promise<{ ok: boolean }> {
    const res = await apiFetch<{ ok: boolean }>(
      `/v1/notes/${encodeURIComponent(noteId)}/comments/${encodeURIComponent(commentId)}/reactions`,
      {
        method: 'POST',
        body: { emoji },
      },
    )
    return res.data
  },

  async removeReaction(noteId: string, commentId: string, emoji: string): Promise<{ ok: boolean }> {
    const res = await apiFetch<{ ok: boolean }>(
      `/v1/notes/${encodeURIComponent(noteId)}/comments/${encodeURIComponent(commentId)}/reactions/${encodeURIComponent(emoji)}`,
      { method: 'DELETE' },
    )
    return res.data
  },

  async deleteComment(noteId: string, commentId: string): Promise<{ ok: boolean }> {
    const res = await apiFetch<{ ok: boolean }>(
      `/v1/notes/${encodeURIComponent(noteId)}/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' },
    )
    return res.data
  },

  async setSharedNoteSpace(
    noteId: string,
    spaceId: string | null,
  ): Promise<{ noteId: string; recipientSpaceId: string | null }> {
    const res = await apiFetch<{ noteId: string; recipientSpaceId: string | null }>(
      `/v1/notes/${encodeURIComponent(noteId)}/shared-space`,
      {
        method: 'PATCH',
        body: { spaceId },
      },
    )
    return res.data
  },
}
