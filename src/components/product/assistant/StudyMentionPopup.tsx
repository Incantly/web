'use client'

import { useState } from 'react'
import { AppIcon } from '../AppIcon'
import { buttonPrimary, buttonSecondary } from '../workspace/ui'
import type { StudyTool } from './studyCardModel'

export type StudyMentionKind = 'QUIZ' | 'FLASHCARDS'

interface StudyMentionPopupProps {
  kind: StudyMentionKind
  onConfirm: (tool: StudyTool, prompt: string) => void
  onCancel: () => void
}

/**
 * Interactive pop-up triggered when the learner picks `@quiz` or `@flashcards`
 * in either personal `AssistantPanel` or `SharedNoteChat`.
 */
export function StudyMentionPopup({ kind, onConfirm, onCancel }: StudyMentionPopupProps) {
  const [quizFormat, setQuizFormat] = useState<'MULTIPLE_CHOICE' | 'MIXED' | 'TRUE_FALSE'>('MULTIPLE_CHOICE')
  const [count, setCount] = useState<number>(kind === 'QUIZ' ? 8 : 12)

  const handleConfirm = () => {
    if (kind === 'QUIZ') {
      const formatCopy =
        quizFormat === 'MULTIPLE_CHOICE'
          ? 'multiple-choice'
          : quizFormat === 'TRUE_FALSE'
            ? 'true/false'
            : 'mixed'
      onConfirm('QUIZ', `Create a ${count}-question ${formatCopy} quiz from this note`)
      return
    }
    onConfirm('FLASHCARDS', `Create ${count} flashcards from this note`)
  }

  return (
    <div
      role="dialog"
      aria-label={kind === 'QUIZ' ? 'Create a quiz' : 'Create flashcards'}
      className="mb-2 rounded-2xl border border-default bg-raised p-3.5 shadow-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface text-foreground">
            <AppIcon name={kind === 'QUIZ' ? 'checkCircle' : 'card'} className="size-4" />
          </span>
          <div>
            <p className="text-sm font-medium text-foreground">
              {kind === 'QUIZ' ? 'Do you want to create a quiz?' : 'Do you want to create flashcards?'}
            </p>
            <p className="text-xs text-muted">
              {kind === 'QUIZ'
                ? 'Choose a format and number of questions.'
                : 'Choose how many cards to generate from this note.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface hover:text-foreground"
        >
          <AppIcon name="close" className="size-3.5" />
        </button>
      </div>

      <div className="mt-3 space-y-2.5">
        {kind === 'QUIZ' ? (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'MULTIPLE_CHOICE', label: 'Multiple choice' },
                { id: 'MIXED', label: 'Mixed' },
                { id: 'TRUE_FALSE', label: 'True / False' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={quizFormat === opt.id}
                onClick={() => setQuizFormat(opt.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  quizFormat === opt.id
                    ? 'border-[#2B62D9] bg-[#2B62D9]/15 text-[#2B62D9] dark:text-[#7BA7FF]'
                    : 'border-default bg-surface text-muted hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-muted">
            {kind === 'QUIZ' ? 'Questions:' : 'Cards:'}
          </span>
          {(kind === 'QUIZ' ? [5, 8, 12] : [10, 12, 20]).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={count === n}
              onClick={() => setCount(n)}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums transition-colors ${
                count === n
                  ? 'border-[#2B62D9] bg-[#2B62D9]/15 text-[#2B62D9] dark:text-[#7BA7FF]'
                  : 'border-default bg-surface text-muted hover:text-foreground'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-end gap-2">
        <button type="button" onClick={onCancel} className={`${buttonSecondary} min-h-8 px-3 text-xs`}>
          Cancel
        </button>
        <button type="button" onClick={handleConfirm} className={`${buttonPrimary} min-h-8 px-3 text-xs`}>
          {kind === 'QUIZ' ? 'Create quiz' : 'Create flashcards'}
        </button>
      </div>
    </div>
  )
}
