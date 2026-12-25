'use client'

import { collabApi } from '@/lib/api/collab'

const AUTH_SUBPROTOCOL = 'incantly-auth'
const MAX_RECONNECT_ATTEMPTS = 6

export interface LiveNotificationPayload {
  id: string
  type: string
  payload: Record<string, unknown>
  createdAt: string
}

export interface UserInboxClientOptions {
  onNotification: (notification: LiveNotificationPayload) => void
  onConnectionChange?: (connected: boolean) => void
}

/**
 * Maintains a hibernatable WebSocket connection to the user's Cloudflare
 * `UserInbox` Durable Object for `<50ms` instant in-app notification pushes,
 * eliminating 45-second polling while connected.
 */
export class UserInboxClient {
  private ws: WebSocket | null = null
  private destroyed = false
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private abortController: AbortController | null = null

  constructor(private readonly options: UserInboxClientOptions) {
    void this.connect()
  }

  private async connect(): Promise<void> {
    if (this.destroyed) return
    this.abortController?.abort()
    this.abortController = new AbortController()

    let auth: { token: string; wsUrl: string }
    try {
      auth = await collabApi.issueToken({ scope: 'inbox' }, this.abortController.signal)
    } catch {
      if (this.destroyed) return
      this.scheduleReconnect()
      return
    }

    if (this.destroyed) return

    const ws = new WebSocket(auth.wsUrl, [AUTH_SUBPROTOCOL, auth.token])
    this.ws = ws

    ws.onopen = () => {
      if (this.destroyed || this.ws !== ws) return
      this.reconnectAttempts = 0
      this.options.onConnectionChange?.(true)
      this.startHeartbeat()
    }

    ws.onmessage = (event) => {
      if (this.destroyed || typeof event.data !== 'string') return
      try {
        const parsed = JSON.parse(event.data) as {
          type?: string
          payload?: LiveNotificationPayload
        }
        if (parsed.type === 'notification' && parsed.payload?.id) {
          this.options.onNotification(parsed.payload)
        }
      } catch {
        // Ignore malformed frame
      }
    }

    ws.onclose = (event) => {
      this.stopHeartbeat()
      if (this.ws === ws) this.ws = null
      this.options.onConnectionChange?.(false)
      if (this.destroyed || event.code === 4403) return
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) return
    this.reconnectAttempts += 1
    const delayMs = Math.min(15_000, 1_000 * Math.pow(2, this.reconnectAttempts - 1))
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

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.stopHeartbeat()
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.abortController?.abort()
    this.ws?.close(1000, 'Inbox client closed')
    this.ws = null
    this.options.onConnectionChange?.(false)
  }
}
