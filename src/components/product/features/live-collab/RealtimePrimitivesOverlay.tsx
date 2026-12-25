'use client'

import { useCallback, useEffect, useState } from 'react'
import type { CloudflareYjsProvider, ServerCollabEvent } from '@/lib/collab/cloudflare-yjs-provider'

export interface FloatingReaction {
  id: string
  emoji: string
  name: string
  color: string
  x: number
  y: number
}

export interface FollowingTarget {
  userId: string
  name: string
  color: string
}

export interface AgentPresenceState {
  status: 'reading' | 'searching' | 'drafting' | 'applying' | 'complete' | 'failed'
  jobId: string
}

const QUICK_REACTIONS = ['🔥', '👏', '💡', '❤️', '👀', '🎉'] as const

const AGENT_LABELS: Record<AgentPresenceState['status'], string> = {
  reading: 'AI is reading this note…',
  searching: 'AI is searching sources…',
  drafting: 'AI is drafting changes…',
  applying: 'AI is applying edits…',
  complete: 'AI finished editing',
  failed: 'AI edit failed',
}

interface RealtimePrimitivesOverlayProps {
  provider: CloudflareYjsProvider | null
  following: FollowingTarget | null
  onStopFollowing: () => void
  onFigureSliderEvent?: (payload: {
    figureId: string
    paramKey: string
    value: number
    fromUserId: string
    name: string
    color: string
  }) => void
  scrollContainerRef?: React.RefObject<HTMLElement | null>
}

/**
 * Renders live Cloudflare Collab real-time primitives:
 * - Floating emoji reactions (`reaction.burst`)
 * - Follow Mode viewport sync banner (`follow.viewport`)
 * - Live AI Agent presence badge (`agent.presence`)
 * - Dispatches live 30fps Solutus figure slider updates (`figure.slider`)
 */
export function RealtimePrimitivesOverlay({
  provider,
  following,
  onStopFollowing,
  onFigureSliderEvent,
  scrollContainerRef,
}: RealtimePrimitivesOverlayProps) {
  const [reactions, setReactions] = useState<FloatingReaction[]>([])
  const [agentPresence, setAgentPresence] = useState<AgentPresenceState | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)

  const pushReaction = useCallback((emoji: string, name: string, color: string, x?: number, y?: number) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const px = typeof x === 'number' ? x : 20 + Math.random() * 60
    const py = typeof y === 'number' ? y : 72
    setReactions((prev) => [...prev.slice(-24), { id, emoji, name, color, x: px, y: py }])
    setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id))
    }, 1800)
  }, [])

  // Handle incoming server events from Cloudflare NoteRoom DO
  const handleEvent = useCallback(
    (event: ServerCollabEvent) => {
      if (event.kind === 'reaction.burst') {
        const emoji = typeof event.payload.emoji === 'string' ? event.payload.emoji : ''
        const name = typeof event.payload.name === 'string' ? event.payload.name : 'Collaborator'
        const color = typeof event.payload.color === 'string' ? event.payload.color : '#2b62d9'
        if (emoji) {
          pushReaction(
            emoji,
            name,
            color,
            typeof event.payload.x === 'number' ? event.payload.x : undefined,
            typeof event.payload.y === 'number' ? event.payload.y : undefined,
          )
        }
        return
      }

      if (event.kind === 'agent.presence') {
        const status = event.payload.status as AgentPresenceState['status'] | undefined
        const jobId = typeof event.payload.jobId === 'string' ? event.payload.jobId : ''
        if (!status || status === 'complete' || status === 'failed') {
          setAgentPresence(null)
        } else {
          setAgentPresence({ status, jobId })
        }
        return
      }

      if (event.kind === 'figure.slider' && onFigureSliderEvent) {
        const { figureId, paramKey, value, fromUserId, name, color } = event.payload
        if (typeof figureId === 'string' && typeof paramKey === 'string' && typeof value === 'number') {
          onFigureSliderEvent({
            figureId,
            paramKey,
            value,
            fromUserId: typeof fromUserId === 'string' ? fromUserId : '',
            name: typeof name === 'string' ? name : 'Collaborator',
            color: typeof color === 'string' ? color : '#2b62d9',
          })
        }
        return
      }

      if (event.kind === 'follow.viewport' && following) {
        if (event.payload.fromUserId !== following.userId) return
        const el = scrollContainerRef?.current ?? document.documentElement
        if (typeof event.payload.scrollTop === 'number') {
          el.scrollTo({ top: event.payload.scrollTop, behavior: 'smooth' })
        } else if (typeof event.payload.ratio === 'number') {
          const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight)
          el.scrollTo({ top: Math.round(maxScroll * event.payload.ratio), behavior: 'smooth' })
        }
      }
    },
    [following, onFigureSliderEvent, pushReaction, scrollContainerRef],
  )

  // Cancel Follow Mode automatically when user manually scrolls via wheel/touch
  useEffect(() => {
    if (!following) return
    const stop = () => onStopFollowing()
    window.addEventListener('wheel', stop, { passive: true, once: true })
    window.addEventListener('touchstart', stop, { passive: true, once: true })
    return () => {
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchstart', stop)
    }
  }, [following, onStopFollowing])

  // Expose event handler via window custom event bridge if parent dispatches through provider
  useEffect(() => {
    const listener = (ev: Event) => {
      const detail = (ev as CustomEvent<ServerCollabEvent>).detail
      if (detail) handleEvent(detail)
    }
    window.addEventListener('incantly:collab-event', listener)
    return () => window.removeEventListener('incantly:collab-event', listener)
  }, [handleEvent])

  const triggerReaction = (emoji: string) => {
    provider?.sendReaction(emoji)
    pushReaction(emoji, 'You', '#2b62d9')
    setPickerOpen(false)
  }

  return (
    <>
      {/* Follow Mode banner */}
      {following && (
        <div
          role="status"
          className="fixed top-14 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-border bg-background/90 px-3.5 py-1.5 text-xs font-medium shadow-md backdrop-blur-md"
        >
          <span
            className="size-2 rounded-full"
            style={{ backgroundColor: following.color }}
            aria-hidden="true"
          />
          <span>Following {following.name}</span>
          <button
            type="button"
            onClick={onStopFollowing}
            className="rounded-full bg-foreground/10 px-2 py-0.5 text-[11px] font-semibold hover:bg-foreground/15"
          >
            Stop
          </button>
        </div>
      )}

      {/* Live AI Agent Presence pill */}
      {agentPresence && (
        <div
          role="status"
          className="fixed top-14 right-6 z-40 flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-600 shadow-sm backdrop-blur-md dark:text-blue-300"
        >
          <span className="size-2 animate-pulse rounded-full bg-blue-500" aria-hidden="true" />
          <span>{AGENT_LABELS[agentPresence.status]}</span>
        </div>
      )}

      {/* Floating ephemeral reactions */}
      <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
        {reactions.map((r) => (
          <div
            key={r.id}
            className="absolute flex items-center gap-1 rounded-full bg-background/85 px-2 py-0.5 text-base shadow-sm backdrop-blur-sm transition-all duration-1000 ease-out"
            style={{
              left: `${r.x}%`,
              top: `${r.y}%`,
              transform: 'translate(-50%, -48px)',
              borderColor: r.color,
              borderWidth: 1,
            }}
          >
            <span>{r.emoji}</span>
            <span className="text-[11px] font-medium text-foreground/80">{r.name}</span>
          </div>
        ))}
      </div>

      {/* Quick reaction picker trigger when live provider is active */}
      {provider && (
        <div className="fixed right-5 bottom-5 z-40 flex flex-col items-end gap-2">
          {pickerOpen && (
            <div className="flex items-center gap-1 rounded-full border border-border bg-background/95 p-1.5 shadow-lg backdrop-blur-md">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => triggerReaction(emoji)}
                  className="flex size-8 items-center justify-center rounded-full text-base transition-transform hover:scale-125 hover:bg-foreground/10"
                  aria-label={`React with ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="flex size-9 items-center justify-center rounded-full border border-border bg-background/90 text-sm shadow-md backdrop-blur-md transition-colors hover:bg-foreground/5"
            title="Send live reaction"
            aria-label="Send live reaction"
          >
            ✨
          </button>
        </div>
      )}
    </>
  )
}
