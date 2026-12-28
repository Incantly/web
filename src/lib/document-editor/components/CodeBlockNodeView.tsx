'use client'

import { useRef, useState } from 'react'
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { MermaidDiagram } from '@/components/product/MermaidDiagram'
import { useAssistantOptional } from '@/hooks/use-assistant'
import { captureElementSnapshot, rememberBlockSnapshot } from '@/components/product/assistant/blockAttachmentPreview'

/**
 * Node view for TipTap `codeBlock`.
 * - Standard code blocks render `<pre><code>` unchanged with lowlight syntax highlighting.
 * - `language="mermaid"` blocks render a sharp-edged `<MermaidDiagram>` preview; clicking the
 *   diagram reveals icon-only Edit / Copy / Expand actions, and Edit toggles the native
 *   `<NodeViewContent>` source drawer underneath.
 */
export function CodeBlockNodeView({ node, selected, editor, getPos }: NodeViewProps) {
  const language = typeof node.attrs.language === 'string' ? node.attrs.language.trim().toLowerCase() : ''
  const isMermaid = language === 'mermaid'
  const text = node.textContent
  const [editing, setEditing] = useState(() => isMermaid && !text.trim())
  const mermaidWrapRef = useRef<HTMLDivElement>(null)
  const assistant = useAssistantOptional()
  const activeNoteId = assistant?.context.note?.id ?? null
  const nodeId = typeof node.attrs.id === 'string' && node.attrs.id.trim() ? node.attrs.id.trim() : 'mermaid'

  if (!isMermaid) {
    return (
      <NodeViewWrapper as="pre" data-language={language || undefined}>
        <code className={language ? `block language-${language}` : 'block'}>
          <NodeViewContent />
        </code>
      </NodeViewWrapper>
    )
  }

  const selectMermaid = (event: React.MouseEvent) => {
    if (!editor.isEditable || editing) return
    const target = event.target as HTMLElement | null
    if (target?.closest('[data-mermaid-toolbar]')) return
    event.preventDefault()
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos === 'number') {
      editor.chain().setNodeSelection(pos).focus().run()
    }
  }

  const placeCursorBelow = () => {
    if (!editor.isEditable) return
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    const afterPos = pos + node.nodeSize
    const nextNode = editor.state.doc.nodeAt(afterPos)
    if (nextNode && nextNode.isTextblock) {
      editor.chain().setTextSelection(afterPos + 1).focus().run()
    } else {
      editor.chain().insertContentAt(afterPos, { type: 'paragraph' }).setTextSelection(afterPos + 1).focus().run()
    }
  }

  return (
    <NodeViewWrapper
      data-mermaid-block="true"
      data-selected={selected && !editing ? 'true' : undefined}
      className="my-3"
    >
      <div ref={mermaidWrapRef} contentEditable={false} onMouseDown={selectMermaid}>
        <MermaidDiagram
          code={text}
          editing={editing}
          selected={selected && !editing}
          onToggleEdit={() => setEditing((v) => !v)}
          onAddToChat={editor.isEditable && activeNoteId ? () => {
            const thumbnailDataUrl = captureElementSnapshot(mermaidWrapRef.current)
            rememberBlockSnapshot(nodeId, thumbnailDataUrl)
            assistant?.attachBlock({
              noteId: activeNoteId,
              kind: 'mermaid',
              targetId: nodeId,
              title: 'Mermaid diagram',
              source: text.trim() || undefined,
              thumbnailDataUrl,
            })
          } : undefined}
        />
      </div>
      <pre
        contentEditable={editing ? undefined : false}
        aria-hidden={editing ? undefined : true}
        className={editing
          ? 'mt-0 overflow-x-auto rounded-none border border-t-0 border-default bg-surface p-3 font-mono text-[0.8125rem] leading-6 text-foreground'
          : 'sr-only'}
      >
        <code className="language-mermaid block font-mono">
          <NodeViewContent />
        </code>
      </pre>
      {editor.isEditable && !editing ? (
        <div
          contentEditable={false}
          data-mermaid-below-hit="true"
          onMouseDown={(event) => {
            event.preventDefault()
            event.stopPropagation()
            placeCursorBelow()
          }}
          className="h-3 w-full cursor-text"
        />
      ) : null}
    </NodeViewWrapper>
  )
}
