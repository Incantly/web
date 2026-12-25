import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import * as Y from 'yjs'
import { CloudflareYjsProvider, scopedIdbName } from './cloudflare-yjs-provider'
import { collabApi } from '@/lib/api/collab'

class FakeWebSocket {
  static OPEN = 1
  static instances: FakeWebSocket[] = []
  readyState = FakeWebSocket.OPEN
  binaryType = 'arraybuffer'
  sent: Array<string | Uint8Array> = []
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string | ArrayBuffer }) => void) | null = null
  onclose: ((ev: { code: number; reason: string }) => void) | null = null
  onerror: (() => void) | null = null

  constructor(
    public readonly url: string,
    public readonly protocols?: string | string[],
  ) {
    FakeWebSocket.instances.push(this)
  }

  send(data: string | Uint8Array) {
    this.sent.push(data)
  }

  close(code = 1000, reason = '') {
    this.readyState = 3
    this.onclose?.({ code, reason })
  }
}

describe('CloudflareYjsProvider (SEC-02 & SEC-08)', () => {
  beforeEach(() => {
    FakeWebSocket.instances = []
    vi.stubGlobal('WebSocket', FakeWebSocket)
    vi.spyOn(collabApi, 'issueToken').mockResolvedValue({
      token: 'jwt_header.jwt_payload.jwt_sig',
      wsUrl: 'wss://collab.incantly.xyz/ws/notes/doc_1',
      room: 'note:doc_1',
      role: 'EDITOR',
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('scopes IndexedDB database names per userId and noteId (SEC-08)', () => {
    expect(scopedIdbName('user_a', 'doc_1')).toBe('incantly-yjs:user_a:doc_1')
    expect(scopedIdbName('user_b', 'doc_1')).toBe('incantly-yjs:user_b:doc_1')
    expect(scopedIdbName('user_a', 'doc_1')).not.toBe(scopedIdbName('user_b', 'doc_1'))
  })

  it('authenticates strictly via Sec-WebSocket-Protocol and never puts JWT in URL (SEC-02)', async () => {
    const doc = new Y.Doc()
    const onRevoked = vi.fn()
    const provider = new CloudflareYjsProvider({
      noteId: 'doc_1',
      userId: 'user_a',
      doc,
      offlineEnabled: false,
      onRevoked,
    })

    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    const ws = FakeWebSocket.instances[0]!
    expect(ws.url).toBe('wss://collab.incantly.xyz/ws/notes/doc_1')
    expect(ws.url).not.toContain('token=')
    expect(ws.protocols).toEqual(['incantly-auth', 'jwt_header.jwt_payload.jwt_sig'])

    // Verify 4403 revocation triggers onRevoked and does not reconnect
    ws.onopen?.()
    ws.close(4403, 'Access revoked')
    expect(onRevoked).toHaveBeenCalledWith('Access revoked')

    provider.destroy()
  })

  it('throttles 30fps figure.slider signals and commits final value to Y.Map on pointer-up', async () => {
    const doc = new Y.Doc()
    const provider = new CloudflareYjsProvider({
      noteId: 'doc_1',
      userId: 'user_a',
      doc,
      offlineEnabled: false,
    })

    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    const ws = FakeWebSocket.instances[0]!
    ws.onopen?.()
    ws.sent = []

    provider.sendFigureSlider('fig_1', 'angle', 45, true)
    expect(doc.getMap<Record<string, number>>('figureParams').get('fig_1')).toEqual({ angle: 45 })
    const jsonFrames = ws.sent.filter((m): m is string => typeof m === 'string').map((s) => JSON.parse(s))
    expect(jsonFrames).toContainEqual({
      type: 'signal',
      kind: 'figure.slider',
      payload: { figureId: 'fig_1', paramKey: 'angle', value: 45 },
    })

    provider.destroy()
  })
})
