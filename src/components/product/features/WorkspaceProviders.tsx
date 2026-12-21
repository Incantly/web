'use client'

import type { ReactNode } from 'react'
import { ArtifactsProvider } from './artifacts/ArtifactsProvider'
import { AssistantProvider } from './assistant/AssistantProvider'
import { BoardsProvider } from './boards/BoardsProvider'
import { BillingProvider } from './billing/BillingProvider'
import { CommentsProvider } from './comments/CommentsProvider'
import { EntitlementsProvider } from './entitlements/EntitlementsProvider'
import { FiguresProvider } from './figures/FiguresProvider'
import { FlashcardsProvider } from './flashcards/FlashcardsProvider'
import { ImportsProvider } from './imports/ImportsProvider'
import { LessonPlansProvider } from './lesson-plans/LessonPlansProvider'
import { LibraryProvider } from './library/LibraryProvider'
import { LiveCollabProvider } from './live-collab/LiveCollabProvider'
import { NavigationProvider } from './navigation/NavigationProvider'
import { NoteBindingsProvider } from './note-bindings/NoteBindingsProvider'
import { QuizProvider } from './quiz/QuizProvider'
import { RoadmapsProvider } from './roadmaps/RoadmapsProvider'
import { NotesProvider } from './notes/NotesProvider'
import { NotificationsProvider } from './notifications/NotificationsProvider'
import { SharedNotesProvider } from './shared-notes/SharedNotesProvider'
import { SharingProvider } from './sharing/SharingProvider'
import { SpacesProvider } from './spaces/SpacesProvider'
import { StudyGuidesProvider } from './study-guides/StudyGuidesProvider'
import { TrashProvider } from './trash/TrashProvider'
import { WorkspaceUIProvider } from './workspace-ui/WorkspaceUIProvider'

/**
 * Every workspace feature context, outermost first. Each one may use the ones above it:
 * UI → Navigation → Quiz → Flashcards → Artifacts → Spaces → Notes → Boards → Trash → SharedNotes → Sharing → LiveCollab → Comments → Notifications → Library → NoteBindings → Imports → Assistant → Billing.
 * Each feature's logic lives in `src/hooks/use-<feature>.ts`; its provider runs it once and shares it.
 * A new API-backed feature adds its hook there and its provider here (see AGENTS.md, "Feature contexts").
 */
export function WorkspaceProviders({ children }: { children: ReactNode }) {
  return <WorkspaceUIProvider>
    <NavigationProvider>
      <QuizProvider>
      <FlashcardsProvider>
      <ArtifactsProvider>
      <StudyGuidesProvider>
      <RoadmapsProvider>
      <LessonPlansProvider>
      <SpacesProvider>
        <NotesProvider>
          <BoardsProvider>
          <TrashProvider>
            <SharedNotesProvider>
              <SharingProvider>
                <LiveCollabProvider>
                  <CommentsProvider>
                    <NotificationsProvider>
                      <LibraryProvider>
                        <NoteBindingsProvider>
                          <ImportsProvider>
                            <FiguresProvider>
                              <AssistantProvider>
                                <BillingProvider>
                                  <EntitlementsProvider>{children}</EntitlementsProvider>
                                </BillingProvider>
                              </AssistantProvider>
                            </FiguresProvider>
                          </ImportsProvider>
                        </NoteBindingsProvider>
                      </LibraryProvider>
                    </NotificationsProvider>
                  </CommentsProvider>
                </LiveCollabProvider>
              </SharingProvider>
            </SharedNotesProvider>
          </TrashProvider>
          </BoardsProvider>
        </NotesProvider>
      </SpacesProvider>
      </LessonPlansProvider>
      </RoadmapsProvider>
      </StudyGuidesProvider>
      </ArtifactsProvider>
      </FlashcardsProvider>
      </QuizProvider>
    </NavigationProvider>
  </WorkspaceUIProvider>
}
