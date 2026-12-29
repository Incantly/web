'use client'

import type { PastedTextAttachment } from '@/hooks/use-pasted-text-attachments'
import { AppIcon } from '../AppIcon'

function formatSize(chars: number): string {
  if (chars >= 1024) return `${(chars / 1024).toFixed(1)} KB`
  return `${chars} chars`
}

export function PastedTextChips({
  files,
  onRemove,
}: {
  files: readonly PastedTextAttachment[]
  onRemove: (id: string) => void
}) {
  if (!files.length) return null

  return (
    <div data-pasted-text-chips="true" className="flex w-full flex-col gap-1.5">
      {files.map((file) => (
        <div
          key={file.id}
          data-pasted-text-chip={file.status}
          className={`flex w-full min-w-0 items-center gap-2 rounded-xl border py-1.5 pl-2.5 pr-1 ${
            file.status === 'error'
              ? 'border-danger/40 bg-danger-surface/60'
              : 'border-default/60 bg-surface'
          }`}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-default bg-canvas text-muted">
            <AppIcon name="document" className="size-4" />
          </span>
          <p className="min-w-0 flex-1 py-0.5 text-xs leading-4">
            <span className="block truncate font-medium text-foreground">{file.filename}</span>
            <span className={`block truncate text-[0.68rem] ${file.status === 'error' ? 'text-danger' : 'text-muted'}`}>
              {file.status === 'attaching'
                ? `${formatSize(file.charCount)} · Saving .txt to note…`
                : file.status === 'error'
                  ? (file.error ?? 'Could not attach text file')
                  : `${formatSize(file.charCount)} · ${file.lineCount} lines · ${file.boundToNote ? 'Added to note' : 'Added to Library'}`}
            </span>
          </p>
          <button
            type="button"
            onClick={() => onRemove(file.id)}
            aria-label={`Remove ${file.filename}`}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:text-foreground"
          >
            <AppIcon name="close" className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
