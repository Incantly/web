'use client'

import { useState } from 'react'
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { MermaidDiagram } from '@/components/product/MermaidDiagram'

/**
 * Node view for TipTap `codeBlock`.
 * - Standard code blocks render `<pre><code>` unchanged with lowlight syntax highlighting.
 * - `language="mermaid"` blocks render a sharp-edged `<MermaidDiagram>` preview; clicking the
 *   diagram reveals icon-only Edit / Copy / Expand actions, and Edit toggles the native
 *   `<NodeViewContent>` source drawer underneath.
 */
export function CodeBlockNodeView({ node }: NodeViewProps) {
  const language = typeof node.attrs.language === 'string' ? node.attrs.language.trim().toLowerCase() : ''
  const isMermaid = language === 'mermaid'
  const text = node.textContent
  const [editing, setEditing] = useState(() => isMermaid && !text.trim())

  if (!isMermaid) {
    return (
      <NodeViewWrapper as="pre" data-language={language || undefined}>
        <code className={language ? `block language-${language}` : 'block'}>
          <NodeViewContent />
        </code>
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper data-mermaid-block="true" className="my-3">
      <div contentEditable={false}>
        <MermaidDiagram
          code={text}
          editing={editing}
          onToggleEdit={() => setEditing((v) => !v)}
        />
      </div>
      <pre
        className={editing
          ? 'mt-0 overflow-x-auto rounded-none border border-t-0 border-default bg-surface p-3 font-mono text-[0.8125rem] leading-6 text-foreground'
          : 'sr-only'}
      >
        <code className="language-mermaid block font-mono">
          <NodeViewContent />
        </code>
      </pre>
    </NodeViewWrapper>
  )
}
