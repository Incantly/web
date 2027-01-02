import { Extension } from '@tiptap/core'
import { isChangeOrigin } from '@tiptap/extension-collaboration'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { buildInlineMathFragment } from './mathPaste'

export const AUTOCOMPLETE_DEBOUNCE_MS = 400
const MIN_PREFIX_CHARS = 12
const MIN_BLOCK_PREFIX_CHARS = 3
const MAX_TYPING_DELTA = 4
const MAX_PREFIX_CHARS = 1_200
const MAX_SUFFIX_CHARS = 250

export const incantlyAutocompletePluginKey = new PluginKey<AutocompletePluginState>(
  'incantlyAutocomplete',
)

export interface GhostState {
  text: string
  pos: number
}

interface AutocompletePluginState extends GhostState {
  /** True only when the immediately preceding transaction was genuine forward local typing. */
  shouldSchedule: boolean
}

export interface NoteAutocompleteFetcher {
  (
    params: { prefix: string; suffix: string; noteTitle: string },
    signal: AbortSignal,
  ): Promise<{ completion: string }>
}

export interface NoteAutocompleteOptions {
  enabled: () => boolean
  noteTitle: () => string
  fetchCompletion: NoteAutocompleteFetcher
  debounceMs?: number
}

const EMPTY_GHOST: GhostState = { text: '', pos: -1 }
const EMPTY_STATE: AutocompletePluginState = { text: '', pos: -1, shouldSchedule: false }
const META_SET = 'incantlyAutocomplete:set'
const META_ACCEPTED = 'incantlyAutocomplete:accepted'

/**
 * If the user typed characters that match the start of the active ghost text,
 * slice the ghost text locally instead of making a new API call.
 */
export function sliceMatchingGhost(
  ghost: GhostState,
  insertedText: string,
  newPos: number,
): GhostState {
  if (!ghost.text || !insertedText) return EMPTY_GHOST
  if (ghost.text.startsWith(insertedText)) {
    const remaining = ghost.text.slice(insertedText.length)
    return remaining ? { text: remaining, pos: newPos } : EMPTY_GHOST
  }
  return EMPTY_GHOST
}

/** Splits off the next word (including any leading space) for Cmd/Ctrl+Right partial accept. */
export function splitNextWord(ghostText: string): { word: string; rest: string } {
  const match = ghostText.match(/^(\s*\S+)/)
  if (!match) return { word: ghostText, rest: '' }
  const word = match[1]
  return { word, rest: ghostText.slice(word.length) }
}

/** True when the text immediately before the cursor looks like an active slash command (e.g. `/head`). */
export function isSlashCommandContext(blockPrefix: string): boolean {
  return /(?:^|\s)\/[^\s]*$/.test(blockPrefix)
}

/** Extracts bounded prefix + suffix around the cursor for Fill-in-the-Middle. */
export function extractCursorContext(state: EditorState): {
  prefix: string
  suffix: string
} | null {
  const { selection, doc } = state
  if (!selection.empty) return null
  const { $from } = selection
  if (!$from.parent.isTextblock) return null
  // Skip code blocks, math blocks, and table cells (so Tab keeps moving between cells).
  if ($from.parent.type.name === 'codeBlock' || $from.parent.type.name === 'mathBlock') {
    return null
  }
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const typeName = $from.node(depth).type.name
    if (typeName === 'tableCell' || typeName === 'tableHeader') return null
  }
  const blockPrefix = $from.parent.textBetween(0, $from.parentOffset, '\n', ' ')
  // Never fire on an empty/near-empty new line right after pressing Enter.
  if (blockPrefix.trim().length < MIN_BLOCK_PREFIX_CHARS) return null
  // Never fire while the user is typing a slash command (`/heading`, `/table`, etc.).
  if (isSlashCommandContext(blockPrefix)) return null

  const from = selection.from
  const docSize = doc.content.size
  const prefixStart = Math.max(0, from - MAX_PREFIX_CHARS)
  const suffixEnd = Math.min(docSize, from + MAX_SUFFIX_CHARS)
  const prefix = doc.textBetween(prefixStart, from, '\n', ' ')
  const suffix = doc.textBetween(from, suffixEnd, '\n', ' ')
  if (prefix.trim().length < MIN_PREFIX_CHARS) return null
  return { prefix, suffix }
}

function createGhostWidget(text: string): HTMLElement {
  const wrapper = document.createElement('span')
  wrapper.className = 'incantly-ghost-text'
  wrapper.setAttribute('data-ghost-text', 'true')
  wrapper.setAttribute('aria-hidden', 'true')
  wrapper.contentEditable = 'false'
  wrapper.appendChild(document.createTextNode(text))

  const hint = document.createElement('span')
  hint.className = 'incantly-ghost-hint'
  hint.textContent = 'Tab'
  wrapper.appendChild(hint)
  return wrapper
}

/**
 * ProseMirror inline ghost-text autocomplete extension.
 *
 * - Renders completions as a `Decoration.widget` so ghost text NEVER mutates
 *   the canonical document, autosave queue, Yjs room, or undo stack until accepted.
 * - Triggers ONLY on genuine local forward typing (never on paste, drop, undo/redo,
 *   Enter into an empty line, slash commands, IME composition, remote Yjs edits,
 *   or Tab acceptance).
 * - Debounces 400ms after typing pauses, slices locally on prefix matches, and
 *   aborts stale in-flight requests via AbortController.
 * - Keybindings: Tab (accept all), Mod-ArrowRight (accept next word), Escape (dismiss).
 */
export const IncantlyAutocomplete = Extension.create<{
  config: () => NoteAutocompleteOptions | null
}>({
  name: 'incantlyAutocomplete',
  priority: 1000,

  addOptions() {
    return { config: () => null }
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        const ghost = incantlyAutocompletePluginKey.getState(this.editor.state)
        if (!ghost?.text || ghost.pos !== this.editor.state.selection.from) {
          return false
        }
        const { from } = this.editor.state.selection
        const { fragment, hasMath } = buildInlineMathFragment(ghost.text, this.editor.state.schema)
        const tr = (hasMath
          ? this.editor.state.tr.replaceWith(from, from, fragment)
          : this.editor.state.tr.insertText(ghost.text, from)
        )
          .setMeta(META_ACCEPTED, true)
          .setMeta(META_SET, EMPTY_GHOST)
        this.editor.view.dispatch(tr)
        return true
      },
      'Mod-ArrowRight': () => {
        const ghost = incantlyAutocompletePluginKey.getState(this.editor.state)
        if (!ghost?.text || ghost.pos !== this.editor.state.selection.from) {
          return false
        }
        const { word, rest } = splitNextWord(ghost.text)
        const { from } = this.editor.state.selection
        const nextPos = from + word.length
        const nextGhost: GhostState = rest ? { text: rest, pos: nextPos } : EMPTY_GHOST
        const tr = this.editor.state.tr
          .insertText(word, from)
          .setMeta(META_ACCEPTED, true)
          .setMeta(META_SET, nextGhost)
        this.editor.view.dispatch(tr)
        return true
      },
      Escape: () => {
        const ghost = incantlyAutocompletePluginKey.getState(this.editor.state)
        if (!ghost?.text) return false
        this.editor.view.dispatch(this.editor.state.tr.setMeta(META_SET, EMPTY_GHOST))
        return true
      },
    }
  },

  addProseMirrorPlugins() {
    const getConfig = this.options.config

    return [
      new Plugin<AutocompletePluginState>({
        key: incantlyAutocompletePluginKey,

        state: {
          init: () => EMPTY_STATE,
          apply(tr, prev, oldState, newState) {
            const explicit = tr.getMeta(META_SET) as GhostState | undefined
            if (explicit !== undefined) {
              return { ...explicit, shouldSchedule: false }
            }

            // Pure meta/decoration transaction (pagination, presence, etc.): preserve ghost text
            // and never signal a new schedule.
            if (!tr.docChanged) {
              if (!prev.text) return EMPTY_STATE
              return newState.selection.empty && newState.selection.from === prev.pos
                ? { text: prev.text, pos: prev.pos, shouldSchedule: false }
                : EMPTY_STATE
            }

            // Ignore remote Yjs edits, paste/drop, undo/redo history, and our own acceptances.
            const uiEvent = tr.getMeta('uiEvent')
            const isNonTyping =
              Boolean(tr.getMeta(META_ACCEPTED)) ||
              Boolean(tr.getMeta('paste')) ||
              Boolean(tr.getMeta('history$')) ||
              uiEvent === 'paste' ||
              uiEvent === 'drop' ||
              isChangeOrigin(tr)

            if (isNonTyping) {
              return EMPTY_STATE
            }

            const delta = newState.doc.content.size - oldState.doc.content.size
            const isSmallForwardInsert =
              delta >= 1 &&
              delta <= MAX_TYPING_DELTA &&
              newState.selection.empty &&
              oldState.selection.empty &&
              newState.selection.from === oldState.selection.from + delta &&
              newState.selection.$from.parent.isTextblock &&
              newState.selection.$from.sameParent(
                newState.doc.resolve(
                  Math.min(oldState.selection.from, newState.doc.content.size),
                ),
              )

            // Local prefix-match slicing when ghost text is already active.
            if (prev.text && isSmallForwardInsert && oldState.selection.from === prev.pos) {
              const inserted = newState.doc.textBetween(
                prev.pos,
                newState.selection.from,
                '\n',
                '',
              )
              if (prev.text.startsWith(inserted)) {
                const sliced = sliceMatchingGhost(prev, inserted, newState.selection.from)
                // Either user matched part of the ghost text (keep showing remainder)
                // or finished typing the entire suggestion (clear without re-triggering).
                return { ...sliced, shouldSchedule: false }
              }
              // User typed a mismatching character -> clear ghost and schedule a fresh completion.
              return { ...EMPTY_GHOST, shouldSchedule: true }
            }

            return { ...EMPTY_GHOST, shouldSchedule: isSmallForwardInsert }
          },
        },

        props: {
          decorations(state) {
            const cfg = getConfig()
            if (!cfg || !cfg.enabled()) return DecorationSet.empty
            const ghost = incantlyAutocompletePluginKey.getState(state)
            if (!ghost?.text || !state.selection.empty || ghost.pos !== state.selection.from) {
              return DecorationSet.empty
            }
            const widget = Decoration.widget(
              ghost.pos,
              () => createGhostWidget(ghost.text),
              { side: 1, ignoreSelection: true, key: `ghost:${ghost.pos}:${ghost.text}` },
            )
            return DecorationSet.create(state.doc, [widget])
          },
          handleDOMEvents: {
            blur(view) {
              const ghost = incantlyAutocompletePluginKey.getState(view.state)
              if (ghost?.text) {
                view.dispatch(view.state.tr.setMeta(META_SET, EMPTY_GHOST))
              }
              return false
            },
          },
        },

        view() {
          let timer: ReturnType<typeof setTimeout> | null = null
          let abortController: AbortController | null = null
          let requestSeq = 0

          const cancelPending = () => {
            if (timer !== null) {
              clearTimeout(timer)
              timer = null
            }
            if (abortController) {
              abortController.abort()
              abortController = null
            }
          }

          const schedule = (view: EditorView) => {
            cancelPending()
            const cfg = getConfig()
            if (!cfg || !cfg.enabled() || !view.editable || !view.hasFocus() || view.composing) {
              return
            }

            const existing = incantlyAutocompletePluginKey.getState(view.state)
            if (existing?.text) return

            const ctx = extractCursorContext(view.state)
            if (!ctx) return

            const anchorPos = view.state.selection.from
            const delay = cfg.debounceMs ?? AUTOCOMPLETE_DEBOUNCE_MS
            const seq = ++requestSeq

            timer = setTimeout(() => {
              timer = null
              const latestCfg = getConfig()
              if (
                !latestCfg ||
                !latestCfg.enabled() ||
                !view.editable ||
                !view.hasFocus() ||
                view.composing
              ) {
                return
              }
              if (view.state.selection.from !== anchorPos || !view.state.selection.empty) return

              const controller = new AbortController()
              abortController = controller

              void latestCfg
                .fetchCompletion(
                  {
                    prefix: ctx.prefix,
                    suffix: ctx.suffix,
                    noteTitle: latestCfg.noteTitle(),
                  },
                  controller.signal,
                )
                .then((res) => {
                  if (controller.signal.aborted || seq !== requestSeq) return
                  const completion = res?.completion ?? ''
                  if (!completion) return
                  // Re-verify cursor, focus, IME, and enabled state before rendering ghost text.
                  const finalCfg = getConfig()
                  if (
                    !finalCfg ||
                    !finalCfg.enabled() ||
                    !view.editable ||
                    !view.hasFocus() ||
                    view.composing ||
                    !view.state.selection.empty ||
                    view.state.selection.from !== anchorPos
                  ) {
                    return
                  }
                  view.dispatch(
                    view.state.tr.setMeta(META_SET, {
                      text: completion,
                      pos: anchorPos,
                    } satisfies GhostState),
                  )
                })
                .catch(() => {
                  /* silent degrade on abort or network failure */
                })
            }, delay)
          }

          return {
            update(view, prevState) {
              const docChanged = !view.state.doc.eq(prevState.doc)
              const selectionChanged = !view.state.selection.eq(prevState.selection)
              // Ignore pure meta/decoration transactions (WebPagination, RemotePresence, ghost meta).
              if (!docChanged && !selectionChanged) return

              const pluginState = incantlyAutocompletePluginKey.getState(view.state)
              if (docChanged) {
                if (pluginState?.shouldSchedule) {
                  schedule(view)
                } else {
                  cancelPending()
                }
                return
              }

              // Selection moved without a doc edit (arrow keys, click, drag).
              cancelPending()
            },
            destroy() {
              cancelPending()
            },
          }
        },
      }),
    ]
  },
})
