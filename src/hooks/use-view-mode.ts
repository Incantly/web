'use client'

import { useCallback, useSyncExternalStore } from 'react'

export type ViewMode = 'grid' | 'list'

const VIEW_MODE_EVENT = 'incantly:view-mode-change'

function readStoredViewMode(storageKey: string, fallback: ViewMode): ViewMode {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (raw === 'grid' || raw === 'list') return raw
  } catch {
    // Ignore private-browsing / storage quota errors
  }
  return fallback
}

function subscribeViewMode(callback: () => void) {
  if (typeof window === 'undefined') return () => {}
  const onChange = () => callback()
  window.addEventListener('storage', onChange)
  window.addEventListener(VIEW_MODE_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(VIEW_MODE_EVENT, onChange)
  }
}

/**
 * Persists a page's grid/list view mode in localStorage so navigating into a note
 * and returning keeps the user's chosen layout.
 */
export function useViewMode(storageKey: string, defaultMode: ViewMode = 'grid') {
  const mode = useSyncExternalStore(
    subscribeViewMode,
    () => readStoredViewMode(storageKey, defaultMode),
    () => defaultMode,
  )

  const setMode = useCallback(
    (next: ViewMode) => {
      try {
        window.localStorage.setItem(storageKey, next)
      } catch {
        // Ignore storage write errors
      }
      window.dispatchEvent(new CustomEvent(VIEW_MODE_EVENT, { detail: { storageKey, next } }))
    },
    [storageKey],
  )

  return [mode, setMode] as const
}
