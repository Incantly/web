import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { buildPastedMathSlice } from './mathPaste'

export interface DocumentImportIssue { code: 'removed-element' | 'removed-attribute' | 'unsafe-url'; message: string }
export interface DocumentImportReport { issues: DocumentImportIssue[] }
export interface DocumentClipboardOptions { onImportReport?: (report: DocumentImportReport) => void; onFiles?: (files: readonly File[]) => void }

const tags = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'CODE', 'PRE', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'A', 'IMG', 'HR'])
export function sanitizeDocumentHtml(html: string): { html: string; report: DocumentImportReport } {
  const documentValue = new DOMParser().parseFromString(html, 'text/html')
  const issues: DocumentImportIssue[] = []
  for (const element of Array.from(documentValue.body.querySelectorAll('*'))) {
    const mathType = element.getAttribute('data-type')
    const isMathNode =
      (element.tagName === 'SPAN' && (mathType === 'inline-math' || element.hasAttribute('data-inline-math'))) ||
      (element.tagName === 'DIV' && mathType === 'block-math')
    if (isMathNode) {
      for (const attribute of Array.from(element.attributes)) {
        if (!['data-type', 'data-latex', 'data-inline-math'].includes(attribute.name)) {
          element.removeAttribute(attribute.name)
        }
      }
      continue
    }
    if (!tags.has(element.tagName)) { issues.push({ code: 'removed-element', message: `Removed ${element.tagName.toLowerCase()}` }); element.replaceWith(...Array.from(element.childNodes)); continue }
    for (const attribute of Array.from(element.attributes)) {
      const allowed = (element.tagName === 'A' && ['href', 'title'].includes(attribute.name)) || (element.tagName === 'IMG' && ['src', 'alt', 'width', 'height'].includes(attribute.name)) || ['colspan', 'rowspan', 'start'].includes(attribute.name)
      if (!allowed) { element.removeAttribute(attribute.name); issues.push({ code: 'removed-attribute', message: `Removed ${attribute.name}` }) }
    }
    for (const name of ['href', 'src']) {
      const value = element.getAttribute(name)
      const ok = name === 'href'
        ? /^(?:https?:|mailto:|tel:)/i.test(value ?? '')
        : /^(?:https?:|data:image\/(?:png|jpe?g|gif|webp|avif);)/i.test(value ?? '')
      if (value && !ok) { element.removeAttribute(name); issues.push({ code: 'unsafe-url', message: `Removed unsafe ${name}` }) }
    }
  }
  return { html: documentValue.body.innerHTML, report: { issues } }
}

export const DocumentClipboard = Extension.create<DocumentClipboardOptions>({
  name: 'incantlyDocumentClipboard',
  addOptions: () => ({}),
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handlePaste: (view, event) => {
            const parentType = view.state.selection.$from.parent.type.name
            if (parentType === 'codeBlock' || parentType === 'blockMath') return false
            const html = event.clipboardData?.getData('text/html') ?? ''
            // If HTML already carries rendered TipTap math nodes, let transformPastedHTML preserve them.
            if (html && /data-type="(?:inline|block)-math"|data-inline-math/i.test(html)) {
              return false
            }
            const plain = event.clipboardData?.getData('text/plain') ?? ''
            if (!plain) return false
            const slice = buildPastedMathSlice(plain, view.state.schema)
            if (!slice) return false
            view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView())
            return true
          },
          transformPastedHTML: (html) => {
            const result = sanitizeDocumentHtml(html)
            this.options.onImportReport?.(result.report)
            return result.html
          },
        },
      }),
    ]
  },
  addStorage() { return {} },
  addKeyboardShortcuts() { return {} },
  onCreate() {
    const view = this.editor.view
    const paste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? [])
      if (files.length) this.options.onFiles?.(files)
    }
    const drop = (event: DragEvent) => {
      const files = Array.from(event.dataTransfer?.files ?? [])
      if (files.length) this.options.onFiles?.(files)
    }
    view.dom.addEventListener('paste', paste)
    view.dom.addEventListener('drop', drop)
    ;(this.storage as { cleanup?: () => void }).cleanup = () => { view.dom.removeEventListener('paste', paste); view.dom.removeEventListener('drop', drop) }
  },
  onDestroy() { (this.storage as { cleanup?: () => void }).cleanup?.() },
})
