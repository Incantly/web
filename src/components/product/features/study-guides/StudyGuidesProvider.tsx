'use client'

import type { ReactNode } from 'react'
import { StudyGuidesContext, useStudyGuidesState } from '@/hooks/use-study-guides'

export function StudyGuidesProvider({ children }: { children: ReactNode }) {
  const value = useStudyGuidesState()
  return <StudyGuidesContext.Provider value={value}>{children}</StudyGuidesContext.Provider>
}
