'use client'

import { useEffect, useRef } from 'react'
import { useAssistant } from '@/hooks/use-assistant'
import { useNavigation } from '@/hooks/use-navigation'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'

/**
 * Every workspace keyboard shortcut in one place (Settings › General lists them):
 * ⌘K search bar (toggles), ⌘J chat (on a note), ⌘\ sidebar (not on a board, which hides it), ⌘, settings. ⌘F (find in note) lives in the editor.
 */
export function useWorkspaceShortcuts() {
  const ui = useWorkspaceUI()
  const { available: chatAvailable } = useAssistant()
  const { activeBoardId } = useNavigation()
  const onBoard = activeBoardId !== null
  // The listener is registered once; it reads the latest actions through a ref.
  const latest = useRef({ ui, chatAvailable, onBoard })
  useEffect(() => { latest.current = { ui, chatAvailable, onBoard } })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return
      const { ui: current, chatAvailable: canChat, onBoard: boardOpen } = latest.current
      const key = event.key.toLowerCase()
      // A board hides the sidebar; the key leaves its open/closed state as it was for when the board closes.
      if (key === '\\') { if (!boardOpen) { event.preventDefault(); current.rail.toggle() } }
      else if (key === ',') { event.preventDefault(); current.openSettings() }
      else if (key === 'j') { if (canChat) { event.preventDefault(); current.toggleAssistant() } }
      else if (key === 'k') { event.preventDefault(); current.toggleSearch() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
