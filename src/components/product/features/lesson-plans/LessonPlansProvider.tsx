'use client'

import type { ReactNode } from 'react'
import { LessonPlansContext, useLessonPlansState } from '@/hooks/use-lesson-plans'

export function LessonPlansProvider({ children }: { children: ReactNode }) {
  const value = useLessonPlansState()
  return <LessonPlansContext.Provider value={value}>{children}</LessonPlansContext.Provider>
}
