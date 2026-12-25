import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import {
  lintTextBlock,
  type SpellcheckIssue,
  type SpellcheckSuggestion,
} from './spellcheckEngine'

export const SPELLCHECK_DEBOUNCE_MS = 300
const MAX_BLOCKS_PER_PASS = 80

export const incantlySpellcheckPluginKey = new PluginKey<SpellcheckPluginState>(
  'incantlySpellcheck',
)

export interface PositionedLint {
  id: string
  from: number
  to: number
  issue: SpellcheckIssue
}

export interface ActiveSpellcheckPopover {
  lint: PositionedLint
  rect: { top: number; bottom: number; left: number; right: number }
}

export interface NoteSpellcheckOptions {
  enabled: () => boolean
  ignoredWords: () => ReadonlySet<string>
  onSelectIssue: (active: ActiveSpellcheckPopover | null) => void
  lintBlock?: (
    text: string,
    ignoredWords: ReadonlySet<string>,
  ) => Promise<SpellcheckIssue[]>
  debounceMs?: number
}

interface SpellcheckPluginState {
  lints: PositionedLint[]
  decorations: DecorationSet
  recheckNonce: number
}

const EMPTY_STATE: SpellcheckPluginState = {
  lints: [],
  decorations: DecorationSet.empty,
  recheckNonce: 0,
}

const META_SET = 'incantlySpellcheck:set'
const META_RECHECK = 'incantlySpellcheck:recheck'

/** Triggers an immediate re-lint (e.g. after toggling Settings or adding a dictionary word). */
export function triggerSpellcheckRecheck(editor: Editor | null): void {
  if (!editor || editor.isDestroyed) return
  editor.view.dispatch(editor.state.tr.setMeta(META_RECHECK, true))
}

/** Applies a chosen suggestion in a single Cmd+Z-undoable ProseMirror transaction. */
export function applySpellcheckFix(
  editor: Editor,
  lint: PositionedLint,
  suggestion: SpellcheckSuggestion,
): boolean {
  if (editor.isDestroyed || !editor.isEditable) return false
  const { from, to } = lint
  const docSize = editor.state.doc.content.size
  if (from < 0 || to > docSize || from > to) return false

  let tr = editor.state.tr
  if (suggestion.kind === 'remove') {
    tr = tr.delete(from, to)
  } else if (suggestion.kind === 'insert_after') {
    tr = tr.insertText(suggestion.replacement, to, to)
  } else {
    tr = tr.insertText(suggestion.replacement, from, to)
  }
  editor.view.dispatch(tr)
  editor.view.focus()
  return true
}

/**
 * Extracts text from a textblock while keeping an exact map from each UTF-16
 * character offset in the extracted string back to its ProseMirror document
 * position (skipping inline atomic nodes like math/chips safely).
 */
export function extractTextblockWithPositions(
  node: ProseMirrorNode,
  contentStartPos: number,
): { text: string; mapOffset: (offset: number) => number } {
  const segments: Array<{ textStart: number; textEnd: number; docStart: number }> = []
  let text = ''

  node.forEach((child, childOffset) => {
    if (child.isText && child.text) {
      const textStart = text.length
      text += child.text
      segments.push({
        textStart,
        textEnd: text.length,
        docStart: contentStartPos + childOffset,
      })
    } else if (child.isInline) {
      // Non-text inline atom (e.g. inline math, live chip): insert a space placeholder
      // so surrounding words don't get glued together into a fake typo.
      text += ' '
    }
  })

  const mapOffset = (offset: number): number => {
    for (const seg of segments) {
      if (offset >= seg.textStart && offset <= seg.textEnd) {
        return seg.docStart + (offset - seg.textStart)
      }
    }
    return -1
  }

  return { text, mapOffset }
}

function buildDecorations(doc: ProseMirrorNode, lints: PositionedLint[]): DecorationSet {
  if (!lints.length) return DecorationSet.empty
  const docSize = doc.content.size
  const decos: Decoration[] = []
  for (const lint of lints) {
    if (lint.from < 0 || lint.to > docSize || lint.to <= lint.from) continue
    decos.push(
      Decoration.inline(lint.from, lint.to, {
        class:
          lint.issue.severity === 'spelling'
            ? 'incantly-lint-spelling'
            : 'incantly-lint-grammar',
        'data-lint-id': lint.id,
      }),
    )
  }
  return DecorationSet.create(doc, decos)
}

function mapLints(
  lints: PositionedLint[],
  mapping: { map: (pos: number, assoc?: number) => number },
  docSize: number,
): PositionedLint[] {
  const next: PositionedLint[] = []
  for (const lint of lints) {
    const from = mapping.map(lint.from, 1)
    const to = mapping.map(lint.to, -1)
    if (from >= 0 && to <= docSize && to > from) {
      next.push({ ...lint, from, to })
    }
  }
  return next
}

/**
 * ProseMirror spelling & grammar checker extension powered by Harper WASM.
 *
 * - Renders red (spelling) and blue (grammar) wavy underlines via
 *   `Decoration.inline` — never mutating document state, autosave, or Yjs.
 * - Cleans up all timers, async tokens, and DOM handlers strictly on destroy.
 */
export const IncantlySpellcheck = Extension.create<{
  config: () => NoteSpellcheckOptions | null
}>({
  name: 'incantlySpellcheck',

  addOptions() {
    return { config: () => null }
  },

  addProseMirrorPlugins() {
    const getConfig = this.options.config

    return [
      new Plugin<SpellcheckPluginState>({
        key: incantlySpellcheckPluginKey,

        state: {
          init: () => EMPTY_STATE,
          apply(tr, prev, _oldState, newState) {
            const explicit = tr.getMeta(META_SET) as PositionedLint[] | undefined
            const recheck = Boolean(tr.getMeta(META_RECHECK))
            const nextNonce = recheck ? prev.recheckNonce + 1 : prev.recheckNonce
            if (explicit !== undefined) {
              return {
                lints: explicit,
                decorations: buildDecorations(newState.doc, explicit),
                recheckNonce: nextNonce,
              }
            }
            if (!tr.docChanged) {
              return recheck ? { ...prev, recheckNonce: nextNonce } : prev
            }
            const mapped = mapLints(prev.lints, tr.mapping, newState.doc.content.size)
            return {
              lints: mapped,
              decorations: prev.decorations.map(tr.mapping, newState.doc),
              recheckNonce: nextNonce,
            }
          },
        },

        props: {
          decorations(state) {
            const cfg = getConfig()
            if (!cfg || !cfg.enabled()) return DecorationSet.empty
            return incantlySpellcheckPluginKey.getState(state)?.decorations ?? DecorationSet.empty
          },
          handleDOMEvents: {
            click(view, event) {
              const cfg = getConfig()
              if (!cfg || !cfg.enabled() || !view.editable) return false
              const target = event.target as HTMLElement | null
              const lintEl = target?.closest?.('[data-lint-id]') as HTMLElement | null
              if (!lintEl) {
                cfg.onSelectIssue(null)
                return false
              }
              const lintId = lintEl.getAttribute('data-lint-id')
              const pluginState = incantlySpellcheckPluginKey.getState(view.state)
              const match = pluginState?.lints.find((l) => l.id === lintId)
              if (!match) {
                cfg.onSelectIssue(null)
                return false
              }
              const rect = lintEl.getBoundingClientRect()
              cfg.onSelectIssue({
                lint: match,
                rect: {
                  top: rect.top,
                  bottom: rect.bottom,
                  left: rect.left,
                  right: rect.right,
                },
              })
              return false
            },
          },
        },

        view(editorView) {
          let timer: ReturnType<typeof setTimeout> | null = null
          let runSeq = 0
          let destroyed = false

          const cancelTimer = () => {
            if (timer !== null) {
              clearTimeout(timer)
              timer = null
            }
          }

          const runLintPass = async (view: EditorView, seq: number) => {
            const cfg = getConfig()
            if (destroyed || !cfg || !cfg.enabled() || !view.editable) {
              if (!destroyed) {
                const cur = incantlySpellcheckPluginKey.getState(view.state)
                if (cur?.lints.length) {
                  view.dispatch(view.state.tr.setMeta(META_SET, []))
                }
              }
              return
            }

            const docSnapshot = view.state.doc
            const ignored = cfg.ignoredWords()
            const lintFn = cfg.lintBlock ?? lintTextBlock

            const blocks: Array<{
              text: string
              mapOffset: (offset: number) => number
              blockPos: number
            }> = []

            docSnapshot.descendants((node, pos) => {
              if (blocks.length >= MAX_BLOCKS_PER_PASS) return false
              if (node.type.name === 'codeBlock' || node.type.name === 'mathBlock') {
                return false
              }
              if (node.isTextblock) {
                const extracted = extractTextblockWithPositions(node, pos + 1)
                if (extracted.text.trim().length >= 2) {
                  blocks.push({ ...extracted, blockPos: pos })
                }
                return false
              }
              return true
            })

            const results: PositionedLint[] = []
            for (const block of blocks) {
              if (destroyed || seq !== runSeq) return
              const issues = await lintFn(block.text, ignored)
              if (destroyed || seq !== runSeq) return
              for (let i = 0; i < issues.length; i += 1) {
                const issue = issues[i]!
                const from = block.mapOffset(issue.start)
                const to = block.mapOffset(issue.end)
                if (from >= 0 && to > from) {
                  results.push({
                    id: `${block.blockPos}:${from}:${to}:${i}`,
                    from,
                    to,
                    issue,
                  })
                }
              }
            }

            if (destroyed || seq !== runSeq) return
            // Only apply if the document hasn't changed while linting ran.
            if (!view.state.doc.eq(docSnapshot)) return
            const latestCfg = getConfig()
            if (!latestCfg || !latestCfg.enabled() || !view.editable) return

            view.dispatch(view.state.tr.setMeta(META_SET, results))
          }

          const schedule = (view: EditorView, immediate = false) => {
            cancelTimer()
            if (destroyed) return
            const cfg = getConfig()
            if (!cfg || !cfg.enabled() || !view.editable) {
              const cur = incantlySpellcheckPluginKey.getState(view.state)
              if (cur?.lints.length) {
                view.dispatch(view.state.tr.setMeta(META_SET, []))
              }
              return
            }
            const seq = ++runSeq
            const delay = immediate ? 0 : (cfg.debounceMs ?? SPELLCHECK_DEBOUNCE_MS)
            timer = setTimeout(() => {
              timer = null
              void runLintPass(view, seq)
            }, delay)
          }

          // Initial lint pass on mount so existing typos in a note underline right away.
          schedule(editorView, false)

          return {
            update(view, prevState) {
              if (destroyed) return
              const docChanged = !view.state.doc.eq(prevState.doc)
              const cfg = getConfig()
              if (docChanged) {
                cfg?.onSelectIssue(null)
                schedule(view, false)
                return
              }
              const cur = incantlySpellcheckPluginKey.getState(view.state)
              const prev = incantlySpellcheckPluginKey.getState(prevState)
              if (cur && prev && cur.recheckNonce !== prev.recheckNonce) {
                cfg?.onSelectIssue(null)
                schedule(view, true)
                return
              }
              if (!cfg?.enabled() && cur?.lints.length) {
                cancelTimer()
                cfg?.onSelectIssue(null)
                view.dispatch(view.state.tr.setMeta(META_SET, []))
              }
            },
            destroy() {
              destroyed = true
              runSeq += 1
              cancelTimer()
              getConfig()?.onSelectIssue(null)
            },
          }
        },
      }),
    ]
  },
})
