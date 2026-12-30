'use client'

import { useCallback, useEffect, useRef } from 'react'
import 'driver.js/dist/driver.css'
import { useCurrentUser } from '../SessionGate'
import { useNavigation } from '@/hooks/use-navigation'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'
import { useMediaQuery } from './sidePanel'
import { TOUR_STEPS, WALKTHROUGH_EVENT, isTourDone, markTourDone, type TourKind, type TourStep } from './walkthroughModel'

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** The first match that is actually on screen: the sidebar exists twice (rail and phone sheet), only one is displayed. */
function findVisible(selector: string): Element | null {
  for (const element of Array.from(document.querySelectorAll(selector))) {
    if (element.getClientRects().length > 0) return element
  }
  return null
}

async function waitForTarget(selector: string, timeoutMs: number): Promise<Element | null> {
  const until = Date.now() + timeoutMs
  for (;;) {
    const found = findVisible(selector)
    if (found || Date.now() >= until) return found
    await sleep(120)
  }
}

type DriverHandle = { destroy: () => void }

/**
 * Runs the first-time walkthroughs (driver.js) and replays them on request. Mount once inside the
 * workspace. It opens the sidebar for sidebar steps (the sheet on phones, the rail on desktop) and puts
 * everything back the way the user had it when the tour ends.
 */
export function Walkthrough() {
  const user = useCurrentUser()
  const nav = useNavigation()
  const ui = useWorkspaceUI()
  const desktop = useMediaQuery('(min-width: 1024px)')

  const live = useRef({ ui, nav, desktop })
  useEffect(() => { live.current = { ui, nav, desktop } })

  const running = useRef(false)
  const driverRef = useRef<DriverHandle | null>(null)

  const start = useCallback(async (kind: TourKind, auto: boolean) => {
    if (running.current) return
    running.current = true
    let started = false
    try {
      const targeted = TOUR_STEPS[kind].filter((step) => step.selector)
      // A freshly opened note or page is still painting: give the first target a moment.
      if (auto && targeted[0]?.selector) await waitForTarget(targeted[0].selector, 4000)
      const steps = TOUR_STEPS[kind].filter((step) => !step.selector || findVisible(step.selector))
      if (steps.filter((step) => step.selector).length < Math.min(2, targeted.length)) return

      const { driver } = await import('driver.js')
      let expandedRail = false

      const prepare = async (step: TourStep) => {
        const { ui: current, desktop: isDesktop } = live.current
        if (step.area === 'sidebar') {
          if (isDesktop) {
            if (!current.rail.expanded) { current.rail.toggle(); expandedRail = true; await sleep(380) }
          } else if (!current.mobileOpen) {
            current.openMobileSidebar()
            await sleep(420)
          }
        } else if (!isDesktop && current.mobileOpen) {
          current.closeMobileSidebar()
          await sleep(320)
        }
        if (step.selector) await waitForTarget(step.selector, 1500)
      }

      const tour = driver({
        showProgress: true,
        animate: true,
        allowClose: true,
        overlayOpacity: 0.55,
        stagePadding: 6,
        stageRadius: 10,
        popoverClass: 'incantly-tour',
        nextBtnText: 'Next',
        prevBtnText: 'Back',
        doneBtnText: 'Done',
        progressText: '{{current}} of {{total}}',
        steps: steps.map((step) => ({
          element: step.selector ? () => findVisible(step.selector!) ?? document.body : undefined,
          popover: {
            title: step.title,
            description: step.description,
            side: step.area === 'sidebar' ? 'right' : 'bottom',
            align: step.area === 'sidebar' ? 'start' : 'center',
          },
        })),
        onNextClick: async () => {
          const index = tour.getActiveIndex() ?? 0
          if (index >= steps.length - 1) { tour.destroy(); return }
          await prepare(steps[index + 1])
          tour.moveNext()
        },
        onPrevClick: async () => {
          const index = tour.getActiveIndex() ?? 0
          if (index <= 0) return
          await prepare(steps[index - 1])
          tour.movePrevious()
        },
        onDestroyed: () => {
          markTourDone(window.localStorage, user.id, kind)
          const { ui: current, desktop: isDesktop } = live.current
          if (expandedRail && isDesktop && current.rail.collapsed) current.rail.toggle()
          if (!isDesktop && current.mobileOpen) current.closeMobileSidebar()
          driverRef.current = null
          running.current = false
        },
      })

      driverRef.current = tour
      started = true
      if (auto) markTourDone(window.localStorage, user.id, kind)
      await prepare(steps[0])
      tour.drive()
    } finally {
      if (!started) running.current = false
    }
  }, [user.id])

  // First visit: Home gets the workspace tour, the first opened note gets the note tour.
  const { view, activeNoteId, activeBoardId } = nav
  useEffect(() => {
    const kind: TourKind | null = activeNoteId ? 'note' : !activeBoardId && view === 'home' ? 'workspace' : null
    if (!kind || isTourDone(window.localStorage, user.id, kind)) return
    const timer = window.setTimeout(() => { void start(kind, true) }, 1600)
    return () => window.clearTimeout(timer)
  }, [user.id, view, activeNoteId, activeBoardId, start])

  // Replay from Settings (or anywhere): the tour for where the user is, unless one is named.
  useEffect(() => {
    const onRequest = async (event: Event) => {
      const requested = (event as CustomEvent<{ kind?: TourKind }>).detail?.kind
      const { nav: current } = live.current
      const kind: TourKind = requested ?? (current.activeNoteId ? 'note' : 'workspace')
      driverRef.current?.destroy()
      if (kind === 'workspace' && (current.view !== 'home' || current.activeBoardId)) {
        current.navigate('home')
        await sleep(700)
      }
      await start(kind, false)
    }
    window.addEventListener(WALKTHROUGH_EVENT, onRequest)
    return () => window.removeEventListener(WALKTHROUGH_EVENT, onRequest)
  }, [start])

  useEffect(() => () => { driverRef.current?.destroy() }, [])

  return null
}
