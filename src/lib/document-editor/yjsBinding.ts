import type { Schema } from '@tiptap/pm/model'
import type { DocumentNode, DocumentOperation } from '@incantly/canvas-core/document'
import type { Awareness } from 'y-protocols/awareness'
import type * as Y from 'yjs'

/** The text fragment Tiptap binds to (the Collaboration extension's default field). */
export const YJS_TEXT_FIELD = 'default'
/** The shared map holding note-level values. */
export const YJS_META_MAP = 'meta'
/** `meta` key for the note title. */
export const YJS_TITLE_KEY = 'title'
/** Mirrors the title input's limit (in code points, as the server counts); longer room values are cut. */
export const MAX_LIVE_TITLE_LENGTH = 300

export type YjsOfflineState = 'loading' | 'empty' | 'loaded'

/**
 * One carried-over legacy edit. `head` is the block as the head checkpoint had it.
 */
export type CarryOverEdit = { operation: DocumentOperation; head: DocumentNode | null }

/** What every live Yjs doc bound to Tiptap exposes. */
export interface YjsRoomDoc {
  readonly id: number
  readonly noteId: string
  readonly roomId: string
  readonly doc: Y.Doc
  readonly fragment: Y.XmlFragment
  readonly field: string
  /** Optional Yjs Awareness instance for live remote cursors and selection highlights. */
  readonly awareness?: Awareness
  offlineState(): YjsOfflineState
  onOfflineState(listener: (state: YjsOfflineState) => void): () => void
  edited(): boolean
  readonly offlineTrusted: boolean
  strandedEdits(schema: Schema): CarryOverEdit[]
  isEmpty(): boolean
  readTitle(): string | null
  writeTitle(title: string): void
  onTitle(listener: (title: string | null) => void): () => void
  destroy(): void
}

/** No-op cleanup hooks kept for sign-out local data clearing. */
export async function clearOpenYjsBindings(): Promise<void> {}
export async function discardRoomCopies(_roomId: string): Promise<void> {}
