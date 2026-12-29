'use client'

import { useSyncExternalStore } from 'react'
import { liveSaveStatus, type LiveSaveStatus } from '@/components/product/workspace/liveCollabModel'
import { useLiveCollab } from '@/hooks/use-live-collab'

export type { LiveSaveStatus }

const subscribeOnline = (onChange: () => void) => {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}
const readOnline = () => navigator.onLine
const readServerOnline = () => true

/**
 * The live note's save indicator: "Saving…" while syncing, "Saved" once synced,
 * "Reconnecting…" while the room is down, and "Offline – changes will sync"
 * while the browser is offline.
 */
export function useLiveSaveStatus(bound: boolean): LiveSaveStatus {
  const { connection, cfSynced } = useLiveCollab()
  const online = useSyncExternalStore(subscribeOnline, readOnline, readServerOnline)
  const sync = cfSynced ? 'synchronized' : 'synchronizing'
  return liveSaveStatus({ sync, online, connection, bound })
}
