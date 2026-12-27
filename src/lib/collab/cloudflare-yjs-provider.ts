'use client'

import * as Y from 'yjs'
import * as syncProtocol from 'y-protocols/sync'
import * as awarenessProtocol from 'y-protocols/awareness'
import * as encoding from 'lib0/encoding'
import * as decoding from 'lib0/decoding'
import { IndexeddbPersistence } from 'y-indexeddb'
import { collabApi, type CollabRole } from '@/lib/api/collab'

const AUTH_SUBPROTOCOL = 'incantly-auth'
const MSG_SYNC = 0
const MSG_AWARENESS = 1
const MAX_RECONNECT_ATTEMPTS = 6
const IDB_PREFIX = 'incantly-yjs'

export type CollabConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'revoked'

export interface ServerCollabEvent {
  type: 'event'
  kind: string
  payload: Record<string, unknown>
  ts: number
}

export interface CloudflareYjsProviderOptions {
  noteId: string
  userId: string
  doc: Y.Doc
  offlineEnabled?: boolean
  onStatus?: (status: CollabConnectionStatus) => void
  onSynced?: () => void
  onEvent?: (event: ServerCollabEvent) => void
  onRoleUpdated?: (role: CollabRole) => void
  onRevoked?: (reason: string) => void
  onError?: (code: string, message: string) => void
}

/** Per-user scoped IndexedDB database name so shared devices never leak cached notes across accounts. */
export function scopedIdbName(userId: string, noteId: string): string {
  return `${IDB_PREFIX}:${userId}:${noteId}`
}

/** Deletes the local IndexedDB cache for a specific note (called on 4403 revocation or 4410 deletion). */
export async function wipeOfflineNote(userId: string, noteId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const dbName = scopedIdbName(userId, noteId)
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(dbName)
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

/** Wipes all locally cached Yjs notes for a user on sign-out (SEC-08). */
export async function wipeAllUserOfflineNotes(userId: string): Promise<void> {
  if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return
  try {
    const dbs = await indexedDB.databases()
    const prefix = `${IDB_PREFIX}:${userId}:`
    await Promise.all(
      dbs
        .filter((db) => db.name && db.name.startsWith(prefix))
        .map(
          (db) =>
            new Promise<void>((resolve) => {
              const req = indexedDB.deleteDatabase(db.name!)
              req.onsuccess = () => resolve()
              req.onerror = () => resolve()
              req.onblocked = () => resolve()
            }),
        ),
    )
  } catch {
    // Non-fatal in browsers that restrict indexedDB.databases()
  }
}

/**
 * Native Cloudflare Durable Object Yjs + Awareness + Real-Time Signals provider.
 * - Authenticates strictly via `Sec-WebSocket-Protocol: ['incantly-auth', jwt]` (never query strings).
 * - Persists offline state to per-user scoped IndexedDB (`incantly-yjs:<userId>:<noteId>`).
 * - Wipes IndexedDB immediately on `4403` revocation or `4410` deletion.
 * - Supports 30fps Solutus figure slider signals, Follow Mode viewport signals, and ephemeral Reactions.
 */
export class CloudflareYjsProvider {
  readonly doc: Y.Doc
  readonly awareness: awarenessProtocol.Awareness
  private readonly noteId: string
  private readonly userId: string
  private readonly options: CloudflareYjsProviderOptions

  private ws: WebSocket | null = null
  private idb: IndexeddbPersistence | null = null
  private destroyed = false
  private synced = false
  private role: CollabRole = 'VIEWER'
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private abortController: AbortController | null = null
  private lastSliderSendAt = 0
  private lastViewportSendAt = 0

  constructor(options: CloudflareYjsProviderOptions) {
    this.options = options
    this.doc = options.doc
    this.noteId = options.noteId
    this.userId = options.userId
    this.awareness = new awarenessProtocol.Awareness(this.doc)

    if (options.offlineEnabled !== false && typeof indexedDB !== 'undefined') {
      this.idb = new IndexeddbPersistence(scopedIdbName(this.userId, this.noteId), this.doc)
    }

    this.doc.on('update', this.handleDocUpdate)
    this.awareness.on('update', this.handleAwarenessUpdate)
    if (typeof window !== 'undefined') {
      window.addEventListener('incantly:collab-send-chat-typing', this.handleWindowChatTyping as EventListener)
    }

    void this.connect()
  }

  private handleWindowChatTyping = (event: CustomEvent<{ noteId?: string; threadId?: string; typing?: boolean; preview?: string }>) => {
    const detail = event.detail
    if (!detail || detail.noteId !== this.noteId || !detail.threadId) return
    this.sendChatTyping(detail.threadId, Boolean(detail.typing), detail.preview)
  }

  get currentRole(): CollabRole {
    return this.role
  }

  private setStatus(status: CollabConnectionStatus): void {
    this.options.onStatus?.(status)
  }

  private async connect(): Promise<void> {
    if (this.destroyed) return
    this.setStatus(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting')

    this.abortController?.abort()
    this.abortController = new AbortController()

    let auth: { token: string; wsUrl: string; role: CollabRole }
    try {
      auth = await collabApi.issueToken({ noteId: this.noteId, scope: 'note' }, this.abortController.signal)
    } catch {
      if (this.destroyed) return
      this.scheduleReconnect()
      return
    }

    if (this.destroyed) return
    this.role = auth.role

    const ws = new WebSocket(auth.wsUrl, [AUTH_SUBPROTOCOL, auth.token])
    ws.binaryType = 'arraybuffer'
    this.ws = ws

    ws.onopen = () => {
      if (this.destroyed || this.ws !== ws) return
      this.reconnectAttempts = 0
      this.setStatus('connected')

      // Send client SyncStep1 so server sends any missing delta
      const enc = encoding.createEncoder()
      encoding.writeVarUint(enc, MSG_SYNC)
      syncProtocol.writeSyncStep1(enc, this.doc)
      ws.send(encoding.toUint8Array(enc))

      // Broadcast initial local awareness state
      if (this.awareness.getLocalState() !== null) {
        const awEnc = encoding.createEncoder()
        encoding.writeVarUint(awEnc, MSG_AWARENESS)
        encoding.writeVarUint8Array(
          awEnc,
          awarenessProtocol.encodeAwarenessUpdate(this.awareness, [this.doc.clientID]),
        )
        ws.send(encoding.toUint8Array(awEnc))
      }

      this.startHeartbeat()
    }

    ws.onmessage = (event) => {
      if (this.destroyed || this.ws !== ws) return
      if (typeof event.data === 'string') {
        this.handleTextFrame(event.data)
        return
      }
      if (event.data instanceof ArrayBuffer) {
        this.handleBinaryFrame(new Uint8Array(event.data))
      }
    }

    ws.onclose = (event) => {
      this.stopHeartbeat()
      if (this.ws === ws) this.ws = null
      if (this.destroyed) return

      // SEC-04 & SEC-08: Immediate revocation / deletion — wipe IndexedDB and never reconnect
      if (event.code === 4403 || event.code === 4410) {
        this.setStatus('revoked')
        void this.idb?.destroy()
        this.idb = null
        void wipeOfflineNote(this.userId, this.noteId)
        this.options.onRevoked?.(event.reason || (event.code === 4410 ? 'Note deleted' : 'Access revoked'))
        return
      }

      this.scheduleReconnect()
    }

    ws.onerror = () => {
      // onclose handles backoff & reconnect
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed) return
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.setStatus('disconnected')
      return
    }
    this.reconnectAttempts += 1
    this.setStatus('reconnecting')
    const delayMs = Math.min(10_000, 500 * Math.pow(2, this.reconnectAttempts - 1))
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      void this.connect()
    }, delayMs)
  }

  private startHeartbeat(): void {
    this.stopHeartbeat()
    this.heartbeatTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }))
      }
    }, 30_000)
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  private handleBinaryFrame(bytes: Uint8Array): void {
    const decoder = decoding.createDecoder(bytes)
    const msgType = decoding.readVarUint(decoder)

    if (msgType === MSG_SYNC) {
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, MSG_SYNC)
      const syncType = syncProtocol.readSyncMessage(decoder, encoder, this.doc, this)
      if (encoding.length(encoder) > 1 && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(encoding.toUint8Array(encoder))
      }
      if (syncType === syncProtocol.messageYjsSyncStep2 && !this.synced) {
        this.synced = true
        this.options.onSynced?.()
      }
      return
    }

    if (msgType === MSG_AWARENESS) {
      const payload = decoding.readVarUint8Array(decoder)
      awarenessProtocol.applyAwarenessUpdate(this.awareness, payload, this)
    }
  }

  private handleTextFrame(raw: string): void {
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>
    } catch {
      return
    }
    if (parsed.type === 'pong') return
    if (parsed.type === 'error') {
      this.options.onError?.(
        typeof parsed.code === 'string' ? parsed.code : 'UNKNOWN',
        typeof parsed.message === 'string' ? parsed.message : 'Collaboration error',
      )
      return
    }
    if (parsed.type === 'event' && typeof parsed.kind === 'string') {
      const ev = parsed as unknown as ServerCollabEvent
      if (ev.kind === 'role.updated' && typeof ev.payload.role === 'string') {
        this.role = ev.payload.role as CollabRole
        this.options.onRoleUpdated?.(this.role)
      }
      if (ev.kind.startsWith('chat.') && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('incantly:collab-chat-event', {
            detail: { noteId: this.noteId, event: ev },
          }),
        )
      }
      this.options.onEvent?.(ev)
    }
  }

  private handleDocUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin === this || this.role !== 'EDITOR') return
    if (this.ws?.readyState !== WebSocket.OPEN) return
    const enc = encoding.createEncoder()
    encoding.writeVarUint(enc, MSG_SYNC)
    syncProtocol.writeUpdate(enc, update)
    this.ws.send(encoding.toUint8Array(enc))
  }

  private handleAwarenessUpdate = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ): void => {
    if (origin === this) return
    if (this.ws?.readyState !== WebSocket.OPEN) return
    const changed = added.concat(updated).concat(removed)
    const enc = encoding.createEncoder()
    encoding.writeVarUint(enc, MSG_AWARENESS)
    encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed))
    this.ws.send(encoding.toUint8Array(enc))
  }

  /** Fire-and-forget floating emoji reaction burst. */
  sendReaction(emoji: string, coords?: { x?: number; y?: number }): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return
    this.ws.send(
      JSON.stringify({
        type: 'signal',
        kind: 'reaction.burst',
        payload: { emoji, ...coords },
      }),
    )
  }

  /**
   * 30fps live Solutus interactive figure slider signal.
   * Pass `commit = true` on pointer-up to also persist the final value into Yjs `Y.Map('figureParams')`.
   */
  sendFigureSlider(figureId: string, paramKey: string, value: number, commit = false): void {
    if (this.role !== 'EDITOR') return
    if (commit) {
      const map = this.doc.getMap<Record<string, number>>('figureParams')
      const prev = map.get(figureId) ?? {}
      map.set(figureId, { ...prev, [paramKey]: value })
    }
    const now = performance.now()
    if (!commit && now - this.lastSliderSendAt < 33) return
    this.lastSliderSendAt = now
    if (this.ws?.readyState !== WebSocket.OPEN) return
    this.ws.send(
      JSON.stringify({
        type: 'signal',
        kind: 'figure.slider',
        payload: { figureId, paramKey, value },
      }),
    )
  }

  /** Ephemeral shared AI chat typing presence (with optional draft preview). */
  sendChatTyping(threadId: string, typing: boolean, preview?: string): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return
    this.ws.send(
      JSON.stringify({
        type: 'signal',
        kind: 'chat.typing',
        payload: { threadId, typing, preview: typing ? (preview ?? '').slice(0, 240) : '' },
      }),
    )
  }

  /** Throttled (100ms) viewport broadcast for Follow Mode. */
  sendFollowViewport(viewport: { scrollTop?: number; ratio?: number; blockId?: string }): void {
    const now = performance.now()
    if (now - this.lastViewportSendAt < 100) return
    this.lastViewportSendAt = now
    if (this.ws?.readyState !== WebSocket.OPEN) return
    this.ws.send(
      JSON.stringify({
        type: 'signal',
        kind: 'follow.viewport',
        payload: viewport,
      }),
    )
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.stopHeartbeat()
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.abortController?.abort()
    this.doc.off('update', this.handleDocUpdate)
    this.awareness.off('update', this.handleAwarenessUpdate)
    if (typeof window !== 'undefined') {
      window.removeEventListener('incantly:collab-send-chat-typing', this.handleWindowChatTyping as EventListener)
    }
    awarenessProtocol.removeAwarenessStates(this.awareness, [this.doc.clientID], 'local-destroy')
    this.ws?.close(1000, 'Client disconnect')
    this.ws = null
    void this.idb?.destroy()
    this.idb = null
  }
}
