'use client'

import type { ReactNode } from 'react'
import { RoadmapsContext, useRoadmapsState } from '@/hooks/use-roadmaps'

export function RoadmapsProvider({ children }: { children: ReactNode }) {
  const value = useRoadmapsState()
  return <RoadmapsContext.Provider value={value}>{children}</RoadmapsContext.Provider>
}
