'use client'

import type { ReactNode } from 'react'
import { FiguresContext, useFiguresState } from '@/hooks/use-figures'

export function FiguresProvider({ children }: { children: ReactNode }) {
  return <FiguresContext.Provider value={useFiguresState()}>{children}</FiguresContext.Provider>
}
