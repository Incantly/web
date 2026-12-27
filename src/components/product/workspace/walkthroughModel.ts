/**
 * The product walkthrough: two short, contextual tours instead of one long one.
 * - `workspace` runs once on Home and covers the sidebar, the start cards and the top bar.
 * - `note` runs once the first time a note opens and covers the editor, AI chat and note actions.
 * Selectors use `data-tour` where we own the markup and stable aria attributes elsewhere, so a
 * step whose target is not on screen is simply skipped.
 */
export type TourKind = 'workspace' | 'note'

/** Where a step lives, so the runner can open the sidebar (or close it on phones) first. */
export type TourArea = 'sidebar' | 'page' | 'center'

export type TourStep = {
  id: string
  area: TourArea
  /** CSS selector for the target; omitted for a centered card. */
  selector?: string
  title: string
  description: string
}

export const WALKTHROUGH_EVENT = 'incantly:walkthrough'

export const TOUR_STEPS: Record<TourKind, readonly TourStep[]> = {
  workspace: [
    {
      id: 'welcome', area: 'center',
      title: 'Welcome to Incantly',
      description: 'A quick tour of where everything lives. It takes under a minute, and you can replay it any time from Settings.',
    },
    {
      id: 'new', area: 'sidebar', selector: '[data-tour="new"]',
      title: 'Create anything from here',
      description: 'Start a note, a Space, add to your Library, or import a file or web page. This button is always one click away.',
    },
    {
      id: 'search', area: 'sidebar', selector: '[data-tour="search"]',
      title: 'Jump to anything',
      description: 'Search every note, Space and source instantly. Press ⌘K (or Ctrl+K) from anywhere.',
    },
    {
      id: 'all-notes', area: 'sidebar', selector: '[data-tour="all-notes"]',
      title: 'All your notes in one place',
      description: 'Notes, notebooks and whiteboards together. Switch between list and grid, or use Select to organize or trash several at once.',
    },
    {
      id: 'spaces', area: 'sidebar', selector: '[data-tour="spaces"]',
      title: 'Spaces keep a topic together',
      description: 'One Space per course or project, with its notes, sources, flashcards, quizzes and roadmaps. Drag a Library file onto a Space to add it.',
    },
    {
      id: 'library', area: 'sidebar', selector: '[data-tour="library"]',
      title: 'Your Library',
      description: 'Upload PDFs, audio, YouTube links or web pages once, then use them in any Space or note.',
    },
    {
      id: 'settings', area: 'sidebar', selector: 'button[aria-label$="Open settings"]',
      title: 'Account and settings',
      description: 'Appearance, notifications, usage and Trash live here. You can replay this walkthrough from Settings too.',
    },
    {
      id: 'start', area: 'page', selector: 'section[aria-label="Start something new"]',
      title: 'Start something new',
      description: 'Write a note, draw in a notebook, open a whiteboard, or import a file, all in one click.',
    },
    {
      id: 'mascot', area: 'page', selector: 'button[aria-label="Customize mascot"]',
      title: 'Make the mascot yours',
      description: 'Change its shape, colors and style. It becomes your AI study partner inside every note.',
    },
    {
      id: 'notifications', area: 'page', selector: 'button[aria-controls$="-notifications"]',
      title: 'Stay in the loop',
      description: 'Comments, mentions and shared notes show up here the moment they happen.',
    },
  ],
  note: [
    {
      id: 'editor', area: 'page', selector: '.ProseMirror',
      title: 'Write naturally, add anything',
      description: 'Type / to insert math, diagrams, tables and interactive figures. Highlight text to format it or leave a comment.',
    },
    {
      id: 'ai', area: 'page', selector: 'button[aria-label="Chat with AI"]',
      title: 'Your AI study partner',
      description: 'Ask grounded questions about this note, generate figures with live sliders, and review suggested edits before you accept them. Shortcut: ⌘J.',
    },
    {
      id: 'actions', area: 'page', selector: 'summary[aria-label="Note actions"]',
      title: 'Share, export and more',
      description: 'Share with teammates, export to PDF, check version history, or turn this note into flashcards.',
    },
  ],
}

const KEY_PREFIX = 'incantly:tour:v1'

export function tourStorageKey(userId: string, kind: TourKind): string {
  return `${KEY_PREFIX}:${userId}:${kind}`
}

export function isTourDone(storage: Pick<Storage, 'getItem'>, userId: string, kind: TourKind): boolean {
  try {
    return storage.getItem(tourStorageKey(userId, kind)) === 'done'
  } catch {
    // Storage blocked (private mode, strict shields): never nag on every page load.
    return true
  }
}

export function markTourDone(storage: Pick<Storage, 'setItem'>, userId: string, kind: TourKind): void {
  try {
    storage.setItem(tourStorageKey(userId, kind), 'done')
  } catch {
    // Nothing to remember it with; the tour only runs when asked for.
  }
}

/** Asks the mounted walkthrough to run: `kind` omitted means the tour for where the user is now. */
export function requestWalkthrough(kind?: TourKind): void {
  window.dispatchEvent(new CustomEvent(WALKTHROUGH_EVENT, { detail: { kind } }))
}
