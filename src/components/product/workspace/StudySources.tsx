'use client'

import { useId } from 'react'
import { Citations, type CitationItem } from '../assistant/Citations'
import { useNavigation } from '@/hooks/use-navigation'
import { sourceChipCopy, type ChipCitation } from './sourceChipModel'

/**
 * Where a card's answer or a quiz explanation came from: a "Sources N" list
 * (closed until clicked), one row per source with its kind and place and a
 * number. A row opens the note, the file in the Library, or the web page.
 */
export function StudySources({ citations, defaultOpen = false }: { citations: readonly ChipCitation[]; defaultOpen?: boolean }) {
  const { openSource, openNote } = useNavigation()
  const idPrefix = useId().replace(/:/g, '')
  if (!citations.length) return null
  const items: CitationItem[] = citations.map((citation, index) => {
    const copy = sourceChipCopy(citation)
    const open = copy.open
    return {
      id: `${index}`,
      title: copy.title,
      detail: [copy.kind, ...copy.where].join(' · '),
      icon: copy.kind === 'Your note' ? 'document' : copy.kind === 'Web page' ? 'globe' : 'file',
      ...(open?.kind === 'web' ? { href: open.url }
        : open?.kind === 'note' ? { onOpen: () => openNote(open.noteId) }
        : open?.kind === 'source' ? { onOpen: () => openSource(open.sourceId) }
        : {}),
    }
  })
  return <div onClick={(e) => e.stopPropagation()} className="w-full text-left">
    <Citations citations={items} idPrefix={`src-${idPrefix}`} defaultOpen={defaultOpen} />
  </div>
}
