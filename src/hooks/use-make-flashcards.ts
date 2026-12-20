'use client'

import { useMutation } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { quickDeckRequest, type FlashcardsTarget } from '@/components/product/workspace/studyModel'
import { useFlashcards, useStartDeck } from '@/hooks/use-flashcards'
import { useNavigation } from '@/hooks/use-navigation'

export type MakeFlashcardsValue = {
  /** False offline: the button stays disabled until the connection returns. */
  canMake: boolean
  making: boolean
  /** Starts a deck from one note or a whole Space with the default options, then opens the deck screen to follow it. Failures toast. */
  makeFlashcards: (target: FlashcardsTarget) => void
}

/** The one-press Make flashcards action used by the note actions menu and the Space New note menu. */
export function useMakeFlashcards(): MakeFlashcardsValue {
  const { online } = useFlashcards()
  const { navigate } = useNavigation()
  const startDeck = useStartDeck()
  const mutation = useMutation({
    mutationFn: startDeck,
    onSuccess: () => navigate('deck:new'),
  })
  const { mutate, isPending } = mutation
  const makeFlashcards = useCallback((target: FlashcardsTarget) => {
    const request = quickDeckRequest(target)
    if (!request || isPending) return
    mutate(request)
  }, [mutate, isPending])
  return useMemo(() => ({ canMake: online, making: isPending, makeFlashcards }), [online, isPending, makeFlashcards])
}
