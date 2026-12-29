'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'
import { useLiveCollab } from '@/hooks/use-live-collab'
import type { NoteSession } from '@/components/product/workspace/useNoteSession'
import type { YjsRoomDoc } from '@/lib/document-editor/yjsBinding'

/**
 * Lifecycle of a live note's room doc (Cloudflare Durable Objects Yjs):
 * - `connecting`: waiting for the room WebSocket and initial server sync.
 * - `ready`: `binding` holds the synced `YjsRoomDoc` for the editor.
 * - `paused`: live access is unavailable (falls back to read-only saved sync).
 */
export type LiveNotePhase = 'connecting' | 'loading' | 'seeding' | 'ready' | 'paused'

export type LiveNote = {
  phase: LiveNotePhase
  /** The Yjs doc to bind to Tiptap; null until `phase === 'ready'`. */
  binding: YjsRoomDoc | null
  /** True while the room WebSocket is connected. */
  attached: boolean
  /** True once the room has completed its first server sync. */
  bound: boolean
  /** The room's title (`meta.title`), or null while absent. */
  title: string | null
  /** Writes `meta.title` into the room (no-op for read-only callers). */
  rename: (title: string) => void
  /** Called by the editor once Tiptap mounts on the live doc. */
  onEditorReady: (editor: Editor) => void
  /** Re-run live join when paused or disconnected. */
  retry: () => void
  /** Dismissible notice, if any. */
  notice: string | null
  dismissNotice: () => void
}

/**
 * Binds an open shared note to its Cloudflare Durable Objects Yjs room doc
 * (`cfProvider` + `cfDoc`) managed by `useLiveCollab`.
 */
export function useLiveNote(noteId: string, session: NoteSession): LiveNote {
  const { roomNoteId, cfProvider, cfDoc, cfSynced, connection, statusRoom, retry: rejoin } = useLiveCollab()
  const enabled = session.live

  const cfDocIdRef = useRef(900_000)
  const cfBinding = useMemo<YjsRoomDoc | null>(() => {
    if (!enabled || !cfProvider || !cfDoc || roomNoteId !== noteId) return null
    const id = ++cfDocIdRef.current
    const fragment = cfDoc.getXmlFragment('default')
    const meta = cfDoc.getMap<unknown>('meta')
    const readTitle = () => {
      const v = meta.get('title')
      return typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : null
    }
    return {
      id,
      noteId,
      roomId: statusRoom?.roomId ?? `note:${noteId}:0`,
      doc: cfDoc,
      fragment,
      field: 'default',
      awareness: cfProvider.awareness,
      offlineState: () => 'loaded',
      onOfflineState: () => () => {},
      edited: () => false,
      offlineTrusted: true,
      strandedEdits: () => [],
      isEmpty: () => fragment.length === 0,
      readTitle,
      writeTitle: (next: string) => { if (next.trim()) meta.set('title', next.trim().slice(0, 300)) },
      onTitle: (listener: (title: string | null) => void) => {
        const handler = () => listener(readTitle())
        meta.observe(handler)
        return () => meta.unobserve(handler)
      },
      destroy: () => {},
    }
  }, [enabled, cfProvider, cfDoc, roomNoteId, noteId, statusRoom?.roomId])

  const [cfTitle, setCfTitle] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!cfBinding) { setCfTitle(null); return }
    setCfTitle(cfBinding.readTitle())
    return cfBinding.onTitle(setCfTitle)
  }, [cfBinding])

  const sessionRef = useRef(session)
  useEffect(() => { sessionRef.current = session })

  const onEditorReady = useCallback((_editor: Editor) => {}, [])
  const rename = useCallback((next: string) => {
    if (!sessionRef.current.canEdit) return
    cfBinding?.writeTitle(next)
  }, [cfBinding])
  const retry = useCallback(() => { rejoin() }, [rejoin])
  const dismissNotice = useCallback(() => setNotice(null), [])

  if (!cfBinding) {
    return {
      phase: connection === 'unavailable' ? 'paused' : 'connecting',
      binding: null,
      attached: false,
      bound: false,
      title: null,
      rename,
      onEditorReady,
      retry,
      notice,
      dismissNotice,
    }
  }

  return {
    phase: cfSynced ? 'ready' : 'connecting',
    binding: cfSynced ? cfBinding : null,
    attached: connection === 'live',
    bound: cfSynced,
    title: cfTitle,
    rename,
    onEditorReady,
    retry,
    notice,
    dismissNotice,
  }
}
