'use client'

import type { ReactNode } from 'react'
import { EntitlementsContext, useEntitlementsState } from '@/hooks/use-entitlements'

export function EntitlementsProvider({ children }: { children: ReactNode }) {
  const value = useEntitlementsState()
  return <EntitlementsContext.Provider value={value}>{children}</EntitlementsContext.Provider>
}
