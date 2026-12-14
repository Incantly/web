import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { evaluateLiveExpr, getFallbackNoteParams, type NoteParamsStore } from './noteParams'

export interface LiveChipsOptions {
  store?: () => NoteParamsStore
}

const LIVE_TOKEN_RE = /\{\{([^{}]{1,300})\}\}/g
const liveChipsKey = new PluginKey<DecorationSet>('incantlyLiveChips')

function buildDecorations(
  doc: Parameters<typeof DecorationSet.create>[0],
  selection: { from: number; to: number },
  store: NoteParamsStore,
): DecorationSet {
  const decorations: Decoration[] = []
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return
    LIVE_TOKEN_RE.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = LIVE_TOKEN_RE.exec(node.text)) !== null) {
      const from = pos + match.index
      const to = from + match[0].length
      // Keep raw `{{expr}}` editable whenever the caret touches it.
      if (selection.from <= to && selection.to >= from) continue
      const evaluated = evaluateLiveExpr(match[1], store)
      if (!evaluated) continue
      decorations.push(
        Decoration.inline(from, to, { class: 'incantly-live-chip__source' }),
        Decoration.widget(
          to,
          () => {
            const chip = document.createElement('span')
            chip.className = 'incantly-live-chip'
            chip.textContent = evaluated.formatted
            if (evaluated.color) {
              chip.style.setProperty('--incantly-chip-color', evaluated.color)
              chip.dataset.colored = 'true'
            }
            return chip
          },
          { side: -1, key: `live:${from}:${evaluated.formatted}:${evaluated.color ?? ''}` },
        ),
      )
    }
  })
  return DecorationSet.create(doc, decorations)
}

/**
 * Renders `{{expr}}` tokens in prose as color-coded live value chips bound to
 * the note's `NoteParamsStore`. Strictly transient view decorations — never
 * alters canonical document JSON or Yjs storage.
 */
export const IncantlyLiveChips = Extension.create<LiveChipsOptions>({
  name: 'incantlyLiveChips',

  addOptions() {
    return {
      store: () => getFallbackNoteParams(),
    }
  },

  addProseMirrorPlugins() {
    const getStore = this.options.store ?? (() => getFallbackNoteParams())
    return [
      new Plugin<DecorationSet>({
        key: liveChipsKey,
        state: {
          init: (_, state) => buildDecorations(state.doc, state.selection, getStore()),
          apply: (tr, prev, _oldState, newState) => {
            if (!tr.docChanged && !tr.selectionSet && !tr.getMeta(liveChipsKey)) return prev
            return buildDecorations(newState.doc, newState.selection, getStore())
          },
        },
        props: {
          decorations: (state) => liveChipsKey.getState(state) ?? DecorationSet.empty,
        },
        view: (editorView) => {
          const store = getStore()
          let scheduled = false
          const unsubscribe = store.subscribeAll(() => {
            if (scheduled || editorView.isDestroyed) return
            scheduled = true
            requestAnimationFrame(() => {
              scheduled = false
              if (editorView.isDestroyed) return
              editorView.dispatch(editorView.state.tr.setMeta(liveChipsKey, true))
            })
          })
          return { destroy: unsubscribe }
        },
      }),
    ]
  },
})
