import type { Editor } from '@tiptap/core'
import type { SlashMenuItem } from '../../lib/document-editor'
import { documentRichCommands } from '../../lib/document-editor/richCommands'
import { getFigureHostOrLocal, SOLUTUS_SDK_VERSION } from '../../lib/document-editor/figureHost'
import { pickFilesForEditor } from '../../lib/document-editor/fileUploads'
import { ASSET_CONTENT_TYPES } from '../../lib/assets/upload'

const imageTypes = ASSET_CONTENT_TYPES.filter((type) => type.startsWith('image/')).join(',')
// Extensions too: browsers report no type for Markdown and caption files.
const anyAssetType = [...ASSET_CONTENT_TYPES, '.md', '.markdown', '.vtt', '.srt'].join(',')

type Command = (editor: Editor) => boolean

const setParagraph: Command = (editor) => editor.chain().focus().setNode('paragraph').run()
const setHeading = (level: 1 | 2): Command => (editor) => editor.chain().focus().setNode('heading', { level }).run()
const toggleBulletList: Command = (editor) => editor.chain().focus().toggleList('bulletList', 'listItem').run()
const toggleOrderedList: Command = (editor) => editor.chain().focus().toggleList('orderedList', 'listItem').run()
const toggleBlockquote: Command = (editor) => editor.chain().focus().toggleWrap('blockquote').run()
const setCodeBlock: Command = (editor) => editor.chain().focus().setNode('codeBlock').run()
const insertMermaidDiagram: Command = (editor) =>
  editor.chain().focus().insertContent({
    type: 'codeBlock',
    attrs: { language: 'mermaid' },
    content: [{ type: 'text', text: 'flowchart LR\n  A["Start"] --> B["Process"] --> C["Done"]' }],
  }).run()
const insertDivider: Command = (editor) => editor.chain().focus().insertContent({ type: 'horizontalRule' }).run()
const insertDetails: Command = (editor) => editor.chain().focus().setDetails().run()
const setQuestionHeading: Command = (editor) =>
  editor.chain().focus().setNode('heading', { level: 2 }).insertContent('What do you want to find out?').run()

const insertSolutusFigure = (
  mode: 'figure' | 'graphing' | 'graphing3d' | 'controls',
  title: string,
  starterScript: string,
  extra?: { layout?: 'full' | 'half'; height?: number; grid?: boolean; axes?: boolean; lockViewport?: boolean },
): Command => (editor) => {
  void getFigureHostOrLocal()
    .create({ mode, script: starterScript, title, sdkVersion: SOLUTUS_SDK_VERSION, ...extra })
    .then((created) => {
      if (editor.isDestroyed) return
      documentRichCommands.insertFigure(editor, {
        figureId: created.id,
        sdkVersion: created.sdkVersion,
        title: created.title,
        caption: created.caption,
      })
    })
    .catch(() => {})
  return true
}

const insertSolutusPair: Command = (editor) => {
  const host = getFigureHostOrLocal()
  void Promise.all([
    host.create({
      mode: 'graphing',
      title: 'Curve A',
      script: 'd = 0.3 in 0..2 with color = #2563eb\nf(x) = exp(-d * x) * sin(x)',
      layout: 'half',
      height: 300,
      sdkVersion: SOLUTUS_SDK_VERSION,
    }),
    host.create({
      mode: 'graphing',
      title: 'Curve B',
      script: 'd = 0.3 in 0..2 with color = #dc2626\ng(x) = exp(-d * x) * cos(x)',
      layout: 'half',
      height: 300,
      sdkVersion: SOLUTUS_SDK_VERSION,
    }),
    host.create({
      mode: 'controls',
      title: 'Damping slider',
      script: 'd = 0.3 in 0..2 with color = #2563eb',
      height: 160,
      sdkVersion: SOLUTUS_SDK_VERSION,
    }),
  ])
    .then(([left, right, controls]) => {
      if (editor.isDestroyed) return
      documentRichCommands.insertFigure(editor, { figureId: left.id, sdkVersion: left.sdkVersion, title: left.title, caption: left.caption })
      documentRichCommands.insertFigure(editor, { figureId: right.id, sdkVersion: right.sdkVersion, title: right.title, caption: right.caption })
      documentRichCommands.insertFigure(editor, { figureId: controls.id, sdkVersion: controls.sdkVersion, title: controls.title, caption: controls.caption })
    })
    .catch(() => {})
  return true
}

const inTable = (editor: Editor): boolean => {
  const { $from } = editor.state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'table') return true
  }
  return false
}

/**
 * Product-flavored slash actions first, then the structural blocks. Every
 * item maps to an existing schema node through canonical-backed commands —
 * no new node or mark types, so no canonical-model mapping, fixture, or
 * migration is required for these.
 *
 * Keywords cover the words people actually type (plurals, h1/h2, "number
 * list", "check list", "ordered list"): an unmatched query silently closes
 * the menu, so a missing alias reads as "Enter does nothing".
 */
export const incantlySlashMenuItems: readonly SlashMenuItem[] = [
  { id: 'paragraph', label: 'Paragraph', description: 'Plain text', keywords: ['text', 'para', 'paragraph', 'plain text'], group: 'Style', command: setParagraph },
  { id: 'heading-1', label: 'Heading 1', description: 'Big title', keywords: ['title', 'h1', 'heading', 'headings', 'header'], group: 'Style', command: setHeading(1) },
  { id: 'heading-2', label: 'Heading 2', description: 'Section subtitle', keywords: ['subtitle', 'h2', 'heading', 'headings', 'subheading', 'header'], group: 'Style', command: setHeading(2) },
  { id: 'blockquote', label: 'Blockquote', description: 'Pull a passage aside', keywords: ['quote', 'quotes', 'citation', 'blockquote'], group: 'Style', command: toggleBlockquote },
  { id: 'checklist', label: 'Checklist', description: 'Track small steps toward an answer', keywords: ['todo', 'todos', 'tasks', 'checklist', 'checklists', 'check list', 'plan'], group: 'Lists', command: (editor) => documentRichCommands.insertChecklist(editor) },
  { id: 'bullet-list', label: 'Bullet list', description: 'Unordered dots', keywords: ['unordered', 'bullet', 'bullets', 'bullet list', 'dot points'], group: 'Lists', command: toggleBulletList },
  { id: 'numbered-list', label: 'Numbered list', description: 'Ordered 1, 2, 3', keywords: ['ordered', 'ordered list', 'numbered', 'number list', 'number lists', 'numbers'], group: 'Lists', command: toggleOrderedList },
  { id: 'question', label: 'Question', description: 'Start from what you want to find out', keywords: ['ask', 'research', 'question', 'questions'], group: 'Blocks', command: setQuestionHeading },
  { id: 'math', label: 'Math block', description: 'Write a formula or equation', keywords: ['math', 'maths', 'formula', 'formulas', 'equation', 'equations', 'latex'], group: 'Blocks', command: (editor) => documentRichCommands.insertMathBlock(editor, '') },
  { id: 'details', label: 'Details', description: 'Collapsible section with a summary', keywords: ['details', 'detail', 'disclosure', 'collapsible', 'collapse', 'toggle', 'summary', 'fold', 'accordion'], group: 'Blocks', command: insertDetails },
  { id: 'code-block', label: 'Code block', description: 'Monospace snippet', keywords: ['code', 'codeblock', 'code block', 'snippet'], group: 'Blocks', command: setCodeBlock },
  { id: 'mermaid-diagram', label: 'Mermaid diagram', description: 'Flowchart, sequence, or state diagram', keywords: ['mermaid', 'flowchart', 'diagram', 'sequence', 'architecture', 'chart', 'graph'], group: 'Blocks', command: insertMermaidDiagram },
  { id: 'divider', label: 'Divider', description: 'A rule across the page', keywords: ['rule', 'line', 'divider', 'horizontal rule', 'separator'], group: 'Blocks', command: insertDivider },
  { id: 'image', label: 'Image', description: 'Upload a picture from your device', keywords: ['image', 'images', 'picture', 'photo', 'photos', 'upload', 'img'], group: 'Insert', command: (editor) => pickFilesForEditor(editor, imageTypes) },
  { id: 'upload', label: 'Upload file', description: 'PDF, audio, text or Markdown', keywords: ['file', 'files', 'upload', 'attach', 'attachment', 'pdf', 'audio', 'document'], group: 'Insert', command: (editor) => pickFilesForEditor(editor, anyAssetType) },
  { id: 'table', label: 'Table', description: 'Organize observations in rows and columns', keywords: ['table', 'tables', 'grid', 'columns'], group: 'Insert', command: () => false, isAvailable: (editor) => !inTable(editor), grid: { maxRows: 6, maxCols: 6, defaultRows: 3, defaultCols: 3, command: (editor, rows, columns) => documentRichCommands.insertTable(editor, { rows, columns }) } },
  { id: 'solutus-figure', label: 'Interactive figure', description: 'Embed a live Solutus figure', keywords: ['figure', 'solutus', 'simulation', 'diagram', 'interactive'], group: 'Insert', command: insertSolutusFigure('figure', 'Interactive Figure', 'f(x) = sin(x)') },
  { id: 'solutus-graph', label: '2D Graph', description: 'Plot functions and data with Solutus', keywords: ['graph', 'plot', '2d', 'graphing', 'curve', 'solutus'], group: 'Insert', command: insertSolutusFigure('graphing', '2D Graph', 'f(x) = sin(x)\ng(x) = cos(x)') },
  { id: 'solutus-3d', label: '3D Scene', description: 'Interactive 3D space with Solutus', keywords: ['3d', 'space', 'surface', 'mesh', 'solutus'], group: 'Insert', command: insertSolutusFigure('graphing3d', '3D Scene', 'f(x, y) = sin(x) * cos(y)') },
  { id: 'solutus-sliders', label: 'Parameter sliders', description: 'Standalone sliders linked to figures & {{expr}} chips', keywords: ['slider', 'sliders', 'parameter', 'controls', 'interactive'], group: 'Insert', command: insertSolutusFigure('controls', 'Parameters', 'd = 0.3 in 0..2 with color = #2563eb\na = 1 in 0..5 with color = #dc2626', { height: 160 }) },
  { id: 'solutus-pair', label: 'Side-by-side figures', description: 'Two linked Solutus graphs in a 2-column row', keywords: ['pair', 'side by side', 'columns', 'two graphs', 'linked', 'spirograph'], group: 'Insert', command: insertSolutusPair },
]
