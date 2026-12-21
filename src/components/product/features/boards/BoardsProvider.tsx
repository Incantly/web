'use client'

import type { ReactNode } from 'react'
import { BoardsContext, useBoardsState } from '@/hooks/use-boards'

/** Shares the boards list, Trash and board actions. The logic lives in `useBoardsState` (`src/hooks/use-boards.ts`); this runs it once and shares it. */
export function BoardsProvider({ children }: { children: ReactNode }) {
  return <BoardsContext.Provider value={useBoardsState()}>{children}</BoardsContext.Provider>
}
