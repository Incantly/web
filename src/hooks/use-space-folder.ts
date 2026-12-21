'use client'

import { useMemo } from 'react'
import { useNavigation } from '@/hooks/use-navigation'
import { useNotes } from '@/hooks/use-notes'
import { useSpaceNotes } from '@/components/product/workspace/useSpaces'
import { coverArt, hashString } from '@/components/product/workspace/glassArtModel'
import { spaceFolderMeta, spaceFolderNotes } from '@/components/product/workspace/homeModel'
import { updatedLabel } from '@/components/product/workspace/SpaceViews'
import type { SpaceRecord } from '@/components/product/workspace/model'

/** What a Space's glass folder shows and does: its newest notes as sheets, and its menu. */
export function useSpaceFolder(space: SpaceRecord) {
  const { navigate } = useNavigation()
  const { createNote } = useNotes()
  const spaceNotes = useSpaceNotes(space.id)
  const loaded = !spaceNotes.isPending
  const sheets = useMemo(() => spaceFolderNotes(spaceNotes.notes, space.homeNoteId).map((note) => ({
    id: note.id,
    name: note.title || 'Untitled note',
    meta: updatedLabel(Date.parse(note.updatedAt) || 0),
    onSelect: () => navigate(`note:${note.id}`),
  })), [spaceNotes.notes, space.homeNoteId, navigate])
  const archived = space.status === 'ARCHIVED'
  const menu = [
    { label: 'Open Space', onSelect: () => navigate(`space:${space.id}`) },
    ...(archived ? [] : [{ label: 'New note here', onSelect: () => createNote({ spaceId: space.id }) }]),
  ]
  return {
    label: space.name,
    meta: spaceFolderMeta(loaded ? spaceNotes.notes.length : null),
    art: coverArt(space.id, space.cover),
    seed: hashString(space.id) % 997,
    sheets,
    menu,
  }
}
