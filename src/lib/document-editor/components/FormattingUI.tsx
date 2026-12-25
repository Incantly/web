import { useCallback, useEffect, useMemo, useRef, useState, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react'
import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { NodeSelection } from '@tiptap/pm/state'
import { useImageAlign } from '@/components/tiptap-ui/image-align-button'
import { useSlashCommandTrigger } from '@/components/tiptap-ui/slash-command-trigger-button'
import { SlashDropdownMenu } from '@/components/tiptap-ui/slash-dropdown-menu'
import { TableGridSelector } from '@/components/tiptap-node/table-node/ui/table-trigger-button/table-grid-selector'
import { Card, CardBody } from '@/components/tiptap-ui-primitive/card'
import { Button } from '@/components/tiptap-ui-primitive/button'
import { Toolbar, ToolbarGroup, ToolbarSeparator } from '@/components/tiptap-ui-primitive/toolbar'
import { TextColorSmallIcon } from '@/components/tiptap-icons/text-color-small-icon'
import { TypeIcon } from '@/components/tiptap-icons/type-icon'
import { AlignLeftIcon } from '@/components/tiptap-icons/align-left-icon'
import { AlignCenterIcon } from '@/components/tiptap-icons/align-center-icon'
import { AlignRightIcon } from '@/components/tiptap-icons/align-right-icon'
import { ListTodoIcon } from '@/components/tiptap-icons/list-todo-icon'
import { TableIcon } from '@/components/tiptap-icons/table-icon'
import { HeadingOneIcon } from '@/components/tiptap-icons/heading-one-icon'
import { HeadingTwoIcon } from '@/components/tiptap-icons/heading-two-icon'
import { ListIcon } from '@/components/tiptap-icons/list-icon'
import { ListOrderedIcon } from '@/components/tiptap-icons/list-ordered-icon'
import { BlockquoteIcon } from '@/components/tiptap-icons/blockquote-icon'
import { ChevronRightIcon } from '@/components/tiptap-icons/chevron-right-icon'
import { CodeBlockIcon } from '@/components/tiptap-icons/code-block-icon'
import { MinusIcon } from '@/components/tiptap-icons/minus-icon'
import { ImageIcon } from '@/components/tiptap-icons/image-icon'
import { PaperclipIcon } from '@/components/tiptap-icons/paperclip-icon'
import { BubbleMenu } from '@tiptap/react/menus'
import { useDocumentEditor } from '../DocumentEditorContext'
import { CODE_BLOCK_LANGUAGES } from '../schema/codeHighlight'
import { documentRichCommands } from '../richCommands'
import { BASE_FONT_SIZE_PT, DOCUMENT_FONT_FAMILIES, FONT_SIZE_PRESETS, matchFontFamilyKey, parseFontSizeToPt } from '../schema/fonts'
import { Select } from '@/components/product/workspace/Select'

type Command = (editor: Editor) => boolean

export interface DollarMathCandidate {
  from: number
  to: number
  latex: string
}

/**
 * Finds a `$latex$` span around a collapsed caret. Code blocks are excluded
 * (a dollar there is literal), and so are existing math atoms (the caret can
 * never sit inside one). Positions are document positions for deleteRange.
 *
 * The caret may sit right after the closing dollar (the natural moment just
 * after typing it). To keep plain currency quiet, collapsed-caret offers
 * require a math-ish character in the span; an explicit text selection of
 * `$...$` always qualifies as deliberate intent.
 */
const MATHY = /[\\^_{}=+]/

export function findDollarMathCandidate(state: Editor['state']): DollarMathCandidate | null {
  const { selection } = state
  if (!selection.empty) {
    const text = state.doc.textBetween(selection.from, selection.to, undefined, '￼')
    const selected = /^\$([^$\n￼]{1,200})\$$/.exec(text)
    if (selected) return { from: selection.from, to: selection.to, latex: selected[1] }
    return null
  }
  const $from = selection.$from
  const parent = $from.parent
  if (!parent.isTextblock || parent.type.name === 'codeBlock') return null
  const text = parent.textBetween(0, parent.content.size, undefined, '￼')
  const pattern = /\$([^$\n￼]{1,200})\$/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text)) !== null) {
    const start = match.index
    const end = start + match[0].length
    if ($from.parentOffset > start && $from.parentOffset <= end && MATHY.test(match[1])) {
      const from = $from.start() + start
      return { from, to: from + match[0].length, latex: match[1] }
    }
  }
  return null
}

interface FormatButtonProps {
  label: string
  shortcut?: string
  active?: boolean
  disabled?: boolean
  command: Command
  editor: Editor
  children: ReactNode
}

/** Word-style alignment glyph: icon plus an accessible name via the button label. */
export function AlignIcon({ alignment }: { alignment: 'left' | 'center' | 'right' }) {
  if (alignment === 'left') return <AlignLeftIcon width={16} height={16} aria-hidden="true" />
  if (alignment === 'center') return <AlignCenterIcon width={16} height={16} aria-hidden="true" />
  return <AlignRightIcon width={16} height={16} aria-hidden="true" />
}

function BoldGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8" />
    </svg>
  )
}

function ItalicGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="19" x2="10" y1="4" y2="4" />
      <line x1="14" x2="5" y1="20" y2="20" />
      <line x1="15" x2="9" y1="4" y2="20" />
    </svg>
  )
}

function UnderlineGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 4v6a6 6 0 0 0 12 0V4" />
      <line x1="4" x2="20" y1="20" y2="20" />
    </svg>
  )
}

function InlineCodeGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </svg>
  )
}

function LineSpacingGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3 8 3-3 3 3" />
      <path d="m3 16 3 3 3-3" />
      <path d="M6 5v14" />
      <line x1="13" x2="21" y1="7" y2="7" />
      <line x1="13" x2="21" y1="12" y2="12" />
      <line x1="13" x2="21" y1="17" y2="17" />
    </svg>
  )
}

function ClearFormattingGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7V4h16v3" />
      <path d="M5 20h6" />
      <path d="M13 4 8 20" />
      <path d="m15 15 5 5" />
      <path d="m20 15-5 5" />
    </svg>
  )
}


function FormatButton({ label, shortcut, active = false, disabled = false, command, editor, children }: FormatButtonProps) {
  const run = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    if (!disabled) command(editor)
  }
  return (
    <Button type="button" variant="ghost" className="incantly-format-button" aria-label={label} aria-pressed={active}
      disabled={disabled} tooltip={shortcut ? `${label} (${shortcut})` : label} onMouseDown={run}>
      {children}
    </Button>
  )
}

function useFormattingState(editor: Editor | null) {
  return useEditorState({
    editor,
    selector: ({ editor: current }) => current ? ({
      editable: current.isEditable,
      bold: current.isActive('bold'), italic: current.isActive('italic'), underline: current.isActive('underline'),
      strike: current.isActive('strike'), code: current.isActive('code'), paragraph: current.isActive('paragraph'),
      heading1: current.isActive('heading', { level: 1 }), heading2: current.isActive('heading', { level: 2 }),
      bulletList: current.isActive('bulletList'), orderedList: current.isActive('orderedList'),
      blockquote: current.isActive('blockquote'), codeBlock: current.isActive('codeBlock'),
      // isActive is range-sensitive and drops when a selection spans out of
      // the block; either selection end inside a code block means the user
      // is working with code (boundary positions resolve to the neighbor).
      inCodeBlock: [current.state.selection.$from, current.state.selection.$to]
        .some((pos) => pos.parent.type.name === 'codeBlock'),
      mathBlock: current.isActive('blockMath'),
      mathLatex: (current.getAttributes('blockMath').latex as string | undefined) ?? '',
      // Image-card alignment (official ImageAlignButton behavior): only when
      // an image node itself is selected; marks never apply to the atom.
      imageSelected: current.state.selection instanceof NodeSelection
        && current.state.selection.node.type.name === 'image',
      imageAlignment: current.state.selection instanceof NodeSelection
        && current.state.selection.node.type.name === 'image'
        ? ((current.getAttributes('image').alignment as string | undefined) ?? null)
        : null,
      inlineMath: current.isActive('inlineMath'),
      textColor: (current.getAttributes('textStyle').color as string | undefined) ?? null,
      fontFamily: matchFontFamilyKey((current.getAttributes('textStyle').fontFamily as string | undefined) ?? ''),
      fontSize: parseFontSizeToPt((current.getAttributes('textStyle').fontSize as string | undefined) ?? ''),
      // Word-style paragraph spacing; headings never carry it (canonical). 
      lineHeight: (current.getAttributes('paragraph').lineHeight as number | undefined) ?? null,
      // textAlign lives on the block (paragraph or heading); either may hold it.
      textAlign: ((current.getAttributes('paragraph').textAlign ?? current.getAttributes('heading').textAlign) as string | undefined) ?? null,
      inlineMathLatex: (current.getAttributes('inlineMath').latex as string | undefined) ?? '',
      dollarMath: findDollarMathCandidate(current.state),
      // Ancestor walk, not isActive: a selection starting on a block
      // boundary resolves outside the table and would read inactive.
      inTable: [current.state.selection.$from, current.state.selection.$to].some((pos) => {
        for (let depth = pos.depth; depth > 0; depth--) {
          if (pos.node(depth).type.name === 'table') return true
        }
        return false
      }),
      codeLanguage: (current.getAttributes('codeBlock').language as string | undefined) ?? '',
      canUndo: current.can().chain().focus().undo().run(),
      canRedo: current.can().chain().focus().redo().run(),
    }) : null,
  })
}

const toggleMark = (name: string): Command => (editor) => editor.chain().focus().toggleMark(name).run()
const setParagraph: Command = (editor) => editor.chain().focus().setNode('paragraph').run()
const setHeading = (level: 1 | 2): Command => (editor) => editor.chain().focus().setNode('heading', { level }).run()
const toggleBulletList: Command = (editor) => editor.chain().focus().toggleList('bulletList', 'listItem').run()
const toggleOrderedList: Command = (editor) => editor.chain().focus().toggleList('orderedList', 'listItem').run()
const toggleBlockquote: Command = (editor) => editor.chain().focus().toggleWrap('blockquote').run()

export interface DocumentToolbarProps extends HTMLAttributes<HTMLDivElement> {
  editor?: Editor | null
}

/**
 * Official slash-trigger behavior: Cmd/Ctrl+/ inserts "/" (which opens the
 * slash menu), plus a visible "+" button wherever rendered. Mount with
 * `hotkeyOnly` where no button surface exists — the product editor relies
 * on the shortcut plus "/" typing and the placeholder hint for discovery.
 */
export function SlashCommandTrigger({ editor: suppliedEditor, hotkeyOnly = false }: {
  editor?: Editor | null
  hotkeyOnly?: boolean
}) {
  const contextualEditor = useDocumentEditor()
  const editor = suppliedEditor ?? contextualEditor
  const { isVisible, canInsert, handleSlashCommand, label, Icon } = useSlashCommandTrigger({
    editor,
    trigger: '/',
    hideWhenUnavailable: true,
  })
  if (!editor || !isVisible || hotkeyOnly) return null
  return (
    <FormatButton
      editor={editor}
      label={label}
      shortcut="Mod-/"
      disabled={!canInsert}
      command={() => handleSlashCommand()}
    >
      <Icon width={18} height={18} />
    </FormatButton>
  )
}

export interface DocumentToolbarProps extends HTMLAttributes<HTMLDivElement> {
  editor?: Editor | null
}

export function DocumentToolbar({ editor: suppliedEditor, className, ...props }: DocumentToolbarProps) {
  const contextualEditor = useDocumentEditor()
  const editor = suppliedEditor ?? contextualEditor
  const state = useFormattingState(editor)
  if (!editor || !state) return null
  const disabled = !state.editable
  return (
    <Toolbar {...props} variant="fixed" className={['incantly-document-toolbar', className].filter(Boolean).join(' ')}
      aria-label={props['aria-label'] ?? 'Document formatting'}>
      <ToolbarGroup>
      <FormatButton editor={editor} label="Undo" shortcut="Mod-Z" disabled={disabled || !state.canUndo}
        command={(current) => current.chain().focus().undo().run()}>↶</FormatButton>
      <FormatButton editor={editor} label="Redo" shortcut="Mod-Shift-Z" disabled={disabled || !state.canRedo}
        command={(current) => current.chain().focus().redo().run()}>↷</FormatButton>
      </ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup>
      <FormatButton editor={editor} label="Paragraph" active={state.paragraph} disabled={disabled} command={setParagraph}>P</FormatButton>
      <FormatButton editor={editor} label="Heading 1" active={state.heading1} disabled={disabled} command={setHeading(1)}>H1</FormatButton>
      <FormatButton editor={editor} label="Heading 2" active={state.heading2} disabled={disabled} command={setHeading(2)}>H2</FormatButton>
      </ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup>
      <FormatButton editor={editor} label="Bold" shortcut="Mod-B" active={state.bold} disabled={disabled} command={toggleMark('bold')}><strong>B</strong></FormatButton>
      <FormatButton editor={editor} label="Italic" shortcut="Mod-I" active={state.italic} disabled={disabled} command={toggleMark('italic')}><em>I</em></FormatButton>
      <FormatButton editor={editor} label="Underline" shortcut="Mod-U" active={state.underline} disabled={disabled} command={toggleMark('underline')}><u>U</u></FormatButton>
      <FormatButton editor={editor} label="Strikethrough" shortcut="Mod-Shift-S" active={state.strike} disabled={disabled} command={toggleMark('strike')}><s>S</s></FormatButton>
      <FormatButton editor={editor} label="Inline code" shortcut="Mod-E" active={state.code} disabled={disabled} command={toggleMark('code')}>&lt;/&gt;</FormatButton>
      </ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup>
      <FormatButton editor={editor} label="Bullet list" active={state.bulletList} disabled={disabled} command={toggleBulletList}>• List</FormatButton>
      <FormatButton editor={editor} label="Numbered list" active={state.orderedList} disabled={disabled} command={toggleOrderedList}>1. List</FormatButton>
      <FormatButton editor={editor} label="Blockquote" active={state.blockquote} disabled={disabled} command={toggleBlockquote}>“”</FormatButton>
      </ToolbarGroup>
    </Toolbar>
  )
}

/**
 * Official image-alignment behavior (`useImageAlign` against our `image`
 * node and `alignment` attribute) rendered with our bubble buttons, so the
 * controls keep our tokens, touch targets, and mousedown selection handling.
 */
function ImageAlignButtons({ editor }: { editor: Editor }) {
  const left = useImageAlign({ editor, align: 'left', extensionName: 'image', attributeName: 'alignment', hideWhenUnavailable: true })
  const center = useImageAlign({ editor, align: 'center', extensionName: 'image', attributeName: 'alignment', hideWhenUnavailable: true })
  const right = useImageAlign({ editor, align: 'right', extensionName: 'image', attributeName: 'alignment', hideWhenUnavailable: true })
  const items = [
    { align: 'left', ...left },
    { align: 'center', ...center },
    { align: 'right', ...right },
  ] as const
  return (
    <span className="incantly-format-align" role="group" aria-label="Image alignment">
      {items.map((item) => {
        const Icon = item.Icon as React.FC<{ width?: number | string; height?: number | string }>
        return (
          <FormatButton
            key={item.align}
            editor={editor}
            label={item.label}
            active={item.isActive}
            disabled={!item.canAlign}
            command={() => { item.handleImageAlign(); return true }}
          >
            <Icon width={18} height={18} />
            <span className="sr-only">{item.label}</span>
          </FormatButton>
        )
      })}
    </span>
  )
}

export interface DocumentBubbleToolbarProps extends Omit<DocumentToolbarProps, 'children'> {
  editor?: Editor | null
  /** App actions on the selected text (e.g. "Add to chat"), shown before the formatting buttons. */
  leading?: (editor: Editor) => ReactNode
}

/** Word-style line-spacing presets. Inside the canonical 0.5–10 gate by construction. */
const LINE_HEIGHT_PRESETS: readonly number[] = [1, 1.15, 1.5, 2, 2.5, 3]

/** A labelled button for the bubble toolbar that keeps the selection (it runs on mousedown, like the format buttons). */
export function DocumentToolbarAction({ label, onRun, children }: { label: string; onRun: () => void; children: ReactNode }) {
  return (
    <Button type="button" variant="ghost" className="incantly-format-button incantly-format-action" aria-label={label} tooltip={label}
      onMouseDown={(event: MouseEvent<HTMLButtonElement>) => { event.preventDefault(); onRun() }}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onRun() } }}>
      {children}
    </Button>
  )
}

export function DocumentBubbleToolbar({ editor: suppliedEditor, className, leading, ...props }: DocumentBubbleToolbarProps) {
  const contextualEditor = useDocumentEditor()
  const editor = suppliedEditor ?? contextualEditor
  const state = useFormattingState(editor)
  if (!editor || !state || !state.editable) return null
  // A detected formula gets a single-purpose bubble: just the convert
  // button, no Bold/Italic/Underline/Code noise. One click converts.
  const validTextColor = /^#[0-9a-f]{6}$/i.test(state.textColor ?? '') ? (state.textColor as string) : null
  const convertOnly = state.dollarMath !== null && !state.mathBlock && !state.inlineMath && !state.inCodeBlock
  // A selected formula gets only its LaTeX editor for the same reason:
  // text marks cannot apply inside a math atom, so the buttons would lie.
  const mathEditing = !convertOnly && (state.mathBlock || state.inlineMath)
  const imageEditing = !convertOnly && !mathEditing && state.imageSelected
  const convertCommand: Command = (current) => {
    const candidate = findDollarMathCandidate(current.state) ?? state.dollarMath
    if (!candidate) return false
    if (current.state.doc.resolve(candidate.from).parent.type.name === 'codeBlock') return false
    // Two steps: deleteRange collapses the selection, and positions
    // before `from` are untouched by the deletion, so the insert
    // lands exactly where the dollars were.
    if (!current.chain().focus().deleteRange({ from: candidate.from, to: candidate.to }).run()) return false
    return current.chain().focus().insertContentAt(candidate.from, { type: 'inlineMath', attrs: { latex: candidate.latex } }).run()
  }
  return (
    <BubbleMenu
      editor={editor}
      shouldShow={({ state: current }) => {
        const selectedNode = 'node' in current.selection
          ? (current.selection as { node?: { type?: { name?: string }; attrs?: { language?: unknown } } }).node
          : null
        if (selectedNode?.type?.name === 'incantlyFigure') return false
        if (
          selectedNode?.type?.name === 'codeBlock' &&
          String(selectedNode.attrs?.language ?? '').trim().toLowerCase() === 'mermaid'
        ) {
          return false
        }
        return !current.selection.empty || findDollarMathCandidate(current) !== null
      }}
    >
      <Toolbar {...props} variant="floating" className={['incantly-document-bubble-toolbar', className].filter(Boolean).join(' ')}
        aria-label={props['aria-label'] ?? 'Selection formatting'}>
        {convertOnly && state.dollarMath ? (
          <FormatButton editor={editor} label={`Convert ${state.dollarMath.latex} to math`} command={convertCommand}>∑</FormatButton>
        ) : mathEditing ? (
          <label className="incantly-format-math">
            <span className="sr-only">Math formula (LaTeX)</span>
            <input
              aria-label="Math formula (LaTeX)"
              type="text"
              placeholder="LaTeX…"
              value={state.mathBlock ? state.mathLatex : state.inlineMathLatex}
              onChange={(event) => {
                // No .focus() here: refocusing the editor on every keystroke
                // would steal the caret out of this input while typing.
                // Re-selecting the atom instead keeps the NodeSelection (and
                // the bubble) alive across the attribute transaction.
                const latex = event.target.value
                const type = state.mathBlock ? 'blockMath' : 'inlineMath'
                const { from } = editor.state.selection
                editor.chain().updateAttributes(type, { latex }).setNodeSelection(from).run()
              }}
            />
          </label>
        ) : imageEditing ? (
          <ImageAlignButtons editor={editor} />
        ) : (
          <>
            {leading ? <><ToolbarGroup>{leading(editor)}</ToolbarGroup><ToolbarSeparator /></> : null}
            {!state.inCodeBlock ? <>
            <ToolbarGroup>
            <span className="incantly-format-font" role="group" aria-label="Font">
              <Select
                aria-label="Font"
                title="Font"
                iconOnly={<TypeIcon width={16} height={16} />}
                className="incantly-format-button"
                value={state.fontFamily ?? ''}
                onChange={(event) => {
                  const family = event.target.value
                  if (family) documentRichCommands.setFontFamily(editor, family)
                  else documentRichCommands.unsetFontFamily(editor)
                }}
              >
                <option value="">Default font</option>
                {DOCUMENT_FONT_FAMILIES.map((option) => (
                  <option key={option.key} value={option.key} style={{ fontFamily: option.stack }}>{option.label}</option>
                ))}
              </Select>
            </span>
            <span className="incantly-format-font-size" role="group" aria-label="Font size">
              <Select
                aria-label="Font size"
                title="Font size"
                className="incantly-format-size-select"
                value={state.fontSize !== null ? String(state.fontSize) : ''}
                onChange={(event) => {
                  const size = event.target.value ? Number(event.target.value) : null
                  if (size === null) documentRichCommands.unsetFontSize(editor)
                  else documentRichCommands.setFontSize(editor, size)
                }}
              >
                {/* Unset shows the inherited body size as a bare number; set text offers Default to clear it. */}
                <option value="">{state.fontSize === null ? BASE_FONT_SIZE_PT : 'Default'}</option>
                {state.fontSize !== null && !FONT_SIZE_PRESETS.includes(state.fontSize) ? <option value={state.fontSize}>{state.fontSize}</option> : null}
                {FONT_SIZE_PRESETS.map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </Select>
            </span>
            </ToolbarGroup>
            <ToolbarSeparator />
            </> : null}
            <ToolbarGroup>
            <FormatButton editor={editor} label="Bold" shortcut="Mod-B" active={state.bold} command={toggleMark('bold')}><BoldGlyph /></FormatButton>
            <FormatButton editor={editor} label="Italic" shortcut="Mod-I" active={state.italic} command={toggleMark('italic')}><ItalicGlyph /></FormatButton>
            <FormatButton editor={editor} label="Underline" shortcut="Mod-U" active={state.underline} command={toggleMark('underline')}><UnderlineGlyph /></FormatButton>
            <FormatButton editor={editor} label="Inline code" shortcut="Mod-E" active={state.code} command={toggleMark('code')}><InlineCodeGlyph /></FormatButton>
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
            {!state.inCodeBlock ? (
              <span className="incantly-format-color" role="group" aria-label="Text color">
                <label title="Text color" className="incantly-format-color-picker">
                  <span className="sr-only">Text color</span>
                  <span aria-hidden="true" className="incantly-format-color-face">
                    <TextColorSmallIcon width={16} height={16} />
                    <span className="incantly-format-color-bar" style={{ backgroundColor: validTextColor ?? 'transparent' }} />
                  </span>
                  <input
                    type="color"
                    aria-label="Text color"
                    className="incantly-format-color-input"
                    value={validTextColor ?? '#000000'}
                    onChange={(event) => { documentRichCommands.setTextColor(editor, event.target.value) }}
                  />
                </label>
                {state.textColor ? (
                  <FormatButton editor={editor} label="Remove text color" command={(current) => documentRichCommands.unsetTextColor(current)}>✕</FormatButton>
                ) : null}
              </span>
            ) : null}
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
            {!state.inCodeBlock ? <>
              <span className="incantly-format-align" role="group" aria-label="Text alignment">
                {(['left', 'center', 'right'] as const).map((alignment) => (
                  <FormatButton
                    key={alignment}
                    editor={editor}
                    label={`Align ${alignment}`}
                    active={state.textAlign === alignment}
                    command={(current) => documentRichCommands.toggleTextAlignment(current, alignment)}
                  >
                    <AlignIcon alignment={alignment} />
                    <span className="sr-only">Align {alignment}</span>
                  </FormatButton>
                ))}
              </span>
              <span className="incantly-format-spacing" role="group" aria-label="Line spacing">
                <Select
                  aria-label="Line spacing"
                  title={state.heading1 || state.heading2 ? 'Line spacing applies to paragraphs' : 'Line spacing'}
                  iconOnly={<LineSpacingGlyph />}
                  className="incantly-format-button"
                  disabled={state.heading1 || state.heading2}
                  value={state.lineHeight !== null && LINE_HEIGHT_PRESETS.includes(state.lineHeight) ? String(state.lineHeight) : ''}
                  onChange={(event) => {
                    const lineHeight = event.target.value ? Number(event.target.value) : null
                    if (lineHeight === null) documentRichCommands.unsetParagraphLineHeight(editor)
                    else documentRichCommands.setParagraphLineHeight(editor, lineHeight)
                  }}
                >
                  <option value="">Default</option>
                  {LINE_HEIGHT_PRESETS.map((lineHeight) => (
                    <option key={lineHeight} value={lineHeight}>{lineHeight}</option>
                  ))}
                </Select>
              </span>
            </> : null}
            <FormatButton editor={editor} label="Reset formatting" command={(current) => current.chain().focus().unsetAllMarks().clearNodes().run()}><ClearFormattingGlyph /></FormatButton>
            </ToolbarGroup>
          </>
        )}
        {state.inCodeBlock ? (
          <label className="incantly-format-language">
            <span className="sr-only">Code language</span>
            <Select
              aria-label="Code language"
              value={CODE_BLOCK_LANGUAGES.some((option) => option.value === state.codeLanguage) ? state.codeLanguage : ''}
              onChange={(event) => {
                const language = event.target.value
                editor.chain().focus().updateAttributes('codeBlock', { language: language || null }).run()
              }}
            >
              <option value="">Plain text</option>
              {CODE_BLOCK_LANGUAGES.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </Select>
          </label>
        ) : null}
      </Toolbar>
    </BubbleMenu>
  )
}

export interface SlashMenuItem {
  id: string
  label: string
  description?: string
  keywords?: readonly string[]
  /** TipTap slash-menu section label. Items retain this grouping while filtered. */
  group?: string
  command: Command
  /**
   * Contextual availability. The menu hides items that return false instead
   * of showing an action that would do nothing (or harm, like nesting a
   * table inside a table cell and blowing out the page width).
   */
  isAvailable?: (editor: Editor) => boolean
  /**
   * Optional size picker. Selecting the menu item opens the grid at its
   * configured default size. Arrows resize, Enter confirms, and Escape closes.
   */
  grid?: SlashMenuGrid
}

export interface SlashMenuGrid {
  maxRows: number
  maxCols: number
  defaultRows: number
  defaultCols: number
  command: (editor: Editor, rows: number, columns: number) => boolean
}

const slashItemIcons = {
  question: TypeIcon,
  checklist: ListTodoIcon,
  math: CodeBlockIcon,
  table: TableIcon,
  paragraph: TypeIcon,
  'heading-1': HeadingOneIcon,
  'heading-2': HeadingTwoIcon,
  'bullet-list': ListIcon,
  'numbered-list': ListOrderedIcon,
  blockquote: BlockquoteIcon,
  details: ChevronRightIcon,
  'code-block': CodeBlockIcon,
  divider: MinusIcon,
  image: ImageIcon,
  upload: PaperclipIcon,
} as const

export const defaultSlashMenuItems: readonly SlashMenuItem[] = [
  { id: 'paragraph', label: 'Paragraph', keywords: ['text'], group: 'Style', command: setParagraph },
  { id: 'heading-1', label: 'Heading 1', keywords: ['title'], group: 'Style', command: setHeading(1) },
  { id: 'heading-2', label: 'Heading 2', keywords: ['subtitle'], group: 'Style', command: setHeading(2) },
  { id: 'bullet-list', label: 'Bullet list', keywords: ['unordered'], group: 'Lists', command: toggleBulletList },
  { id: 'numbered-list', label: 'Numbered list', keywords: ['ordered'], group: 'Lists', command: toggleOrderedList },
  { id: 'blockquote', label: 'Blockquote', keywords: ['quote'], group: 'Style', command: toggleBlockquote },
  { id: 'code-block', label: 'Code block', keywords: ['code'], group: 'Blocks', command: (editor) => editor.chain().focus().setNode('codeBlock').run() },
  { id: 'divider', label: 'Divider', keywords: ['rule', 'line'], group: 'Blocks', command: (editor) => editor.chain().focus().insertContent({ type: 'horizontalRule' }).run() },
]

export interface DocumentSlashMenuProps extends HTMLAttributes<HTMLDivElement> {
  editor?: Editor | null
  items?: readonly SlashMenuItem[]
  renderItem?: (item: SlashMenuItem) => ReactNode
}

interface SlashGridState {
  item: SlashMenuItem
  grid: SlashMenuGrid
  top: number
  left: number
  width: number
}

function SlashTablePicker({ grid, editor, onClose }: {
  grid: SlashGridState
  editor: Editor
  onClose: () => void
}) {
  const [hoveredCell, setHoveredCell] = useState({
    row: grid.grid.defaultRows - 1,
    col: grid.grid.defaultCols - 1,
  })
  const pickerRef = useRef<HTMLDivElement>(null)
  const insert = useCallback((row: number, col: number) => {
    // The picker held focus; hand it back so typing lands in the new table's first cell.
    if (grid.grid.command(editor, row + 1, col + 1)) { onClose(); editor.commands.focus() }
  }, [editor, grid.grid, onClose])

  // Choosing the menu item with Enter opens the picker mid-event, so that same keydown reaches the
  // listener below. Only keys pressed after the picker appeared count, or Enter would insert the
  // default size before the user sees the grid.
  const [openedAt] = useState(() => performance.now())

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.timeStamp <= openedAt) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        editor.commands.focus()
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        insert(hoveredCell.row, hoveredCell.col)
        return
      }
      const deltas: Record<string, readonly [number, number] | undefined> = {
        ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
      }
      const delta = deltas[event.key]
      if (!delta) return
      event.preventDefault()
      setHoveredCell((current) => ({
        row: Math.max(0, Math.min(grid.grid.maxRows - 1, current.row + delta[0])),
        col: Math.max(0, Math.min(grid.grid.maxCols - 1, current.col + delta[1])),
      }))
    }
    window.addEventListener('keydown', onKeyDown)
    pickerRef.current?.focus()
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editor, grid.grid.maxCols, grid.grid.maxRows, hoveredCell, insert, onClose, openedAt])

  return (
    <Card ref={pickerRef} tabIndex={-1} className="tiptap-slash-table-picker" role="dialog" aria-label={`${grid.item.label} size`}
      style={{ top: grid.top, left: grid.left, width: grid.width }}>
      <CardBody>
        <TableGridSelector
          maxRows={grid.grid.maxRows}
          maxCols={grid.grid.maxCols}
          hoveredCell={hoveredCell}
          onCellHover={(row, col) => setHoveredCell({ row, col })}
          onCellClick={insert}
          onMouseLeave={() => undefined}
        />
      </CardBody>
    </Card>
  )
}
/** The stock Tiptap slash menu, with our canonical commands as menu actions. */
export function DocumentSlashMenu({ editor: suppliedEditor, items = defaultSlashMenuItems }: DocumentSlashMenuProps) {
  const contextualEditor = useDocumentEditor()
  const editor = suppliedEditor ?? contextualEditor
  const [grid, setGrid] = useState<SlashGridState | null>(null)
  const openGrid = useCallback((activeEditor: Editor, item: SlashMenuItem) => {
    if (!item.grid || activeEditor.isDestroyed) return
    try {
      const caret = activeEditor.view.coordsAtPos(activeEditor.state.selection.from)
      const editorRect = activeEditor.view.dom.getBoundingClientRect()
      const gutter = 8
      const width = Math.max(
        0,
        Math.min(288, editorRect.width - gutter * 2, window.innerWidth - gutter * 2),
      )
      const left = Math.max(
        editorRect.left + gutter,
        Math.min(caret.left, editorRect.right - width - gutter),
      )
      setGrid({
        item,
        grid: item.grid,
        top: Math.max(gutter, Math.min(caret.bottom + gutter, window.innerHeight - 272)),
        left,
        width,
      })
    } catch {
      setGrid({ item, grid: item.grid, top: 8, left: 8, width: Math.min(288, Math.max(0, window.innerWidth - 16)) })
    }
  }, [])
  const availabilityKey = useEditorState({
    editor,
    selector: ({ editor: activeEditor }) => activeEditor
      ? items.map((item) => item.isAvailable?.(activeEditor) !== false ? '1' : '0').join('')
      : '',
  })
  const customItems = useMemo(() => {
    void availabilityKey
    return items.filter((item) => editor && item.isAvailable?.(editor) !== false).map((item) => ({
      title: item.label,
      subtext: item.description,
      keywords: [...(item.keywords ?? [])],
      badge: slashItemIcons[item.id as keyof typeof slashItemIcons] ?? TypeIcon,
      group: item.group ?? 'Blocks',
      onSelect: ({ editor: activeEditor }: { editor: Editor }) => {
        if (item.grid) openGrid(activeEditor, item)
        else item.command(activeEditor)
      },
    }))
  }, [availabilityKey, editor, items, openGrid])

  if (!editor) return null
  return (
    <>
    <SlashDropdownMenu
      editor={editor}
      config={{ enabledItems: [], customItems, showGroups: true }}
    />
    {grid ? <SlashTablePicker grid={grid} editor={editor} onClose={() => setGrid(null)} /> : null}
    </>
  )
}
