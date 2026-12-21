'use client'

import { useMemo, useState } from 'react'
import { useBoards } from '@/hooks/use-boards'
import { useNotes } from '@/hooks/use-notes'
import { useSpaces } from '@/hooks/use-spaces'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'
import { START_ITEMS, continueCounts, continueItems, homeSpaces, type ContinueFilter, type StartAction } from '@/components/product/workspace/homeModel'

export const CONTINUE_TABS: { id: ContinueFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'notes', label: 'Notes' },
  { id: 'boards', label: 'Boards' },
]

/** Home page behaviour: the start row, the Continue filter and the Spaces column. No shared state, so no provider. */
export function useHome() {
  const { notes, createNote } = useNotes()
  const { boards, createBoard } = useBoards()
  const { spaces } = useSpaces()
  const { openImport, openDialog } = useWorkspaceUI()
  const [filter, setFilter] = useState<ContinueFilter>('all')

  const items = useMemo(() => continueItems(notes, filter, undefined, boards), [notes, filter, boards])
  const counts = useMemo(() => continueCounts(notes, boards), [notes, boards])
  const topSpaces = useMemo(() => homeSpaces(spaces), [spaces])
  const spacesTotal = useMemo(() => spaces.filter((space) => space.status === 'ACTIVE').length, [spaces])
  const tabs = useMemo(() => CONTINUE_TABS.map((tab) => ({ ...tab, count: counts[tab.id] })), [counts])

  function start(action: StartAction) {
    if (action === 'note') createNote()
    if (action === 'import') openImport({ mode: 'file' })
    if (action === 'notebook' || action === 'whiteboard') createBoard(action)
  }

  return { startItems: START_ITEMS, start, filter, setFilter, tabs, items, topSpaces, spacesTotal, notesTotal: notes.length, workTotal: notes.length + boards.length, newSpace: () => openDialog('space') }
}
