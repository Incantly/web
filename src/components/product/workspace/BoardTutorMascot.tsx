'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Board } from '@incantly/board'
import { AppIcon } from '../AppIcon'
import { ThinkingStatus } from '../assistant/ThinkingStates'
import { useBoardLiveTutor } from '@/hooks/use-board-live-tutor'
import { apiErrorMessage } from '../../../lib/api/errors'
import {
  tutorApi,
  type CreateTutorPersonalityRequest,
  type TutorPersonalityDto,
  type TutorSurface,
  type TutorTeachingStyle,
  type TutorVoiceDto,
} from '../../../lib/api/tutor'
import { AssistantSidebarMascot } from './AssistantMascotButton'
import { Select } from './Select'
import { Dialog, buttonPrimary, buttonSecondary, inputClass, labelClass } from './ui'

const FALLBACK_VOICES: TutorVoiceDto[] = [
  { id: 'Puck', displayName: 'Puck', tone: 'Upbeat', description: 'Energetic and curious' },
  { id: 'Charon', displayName: 'Charon', tone: 'Calm', description: 'Measured and steady' },
  { id: 'Kore', displayName: 'Kore', tone: 'Crisp', description: 'Clear and structured' },
  { id: 'Aoede', displayName: 'Aoede', tone: 'Warm', description: 'Friendly and encouraging' },
]

const FALLBACK_PERSONALITIES: TutorPersonalityDto[] = [
  {
    id: 'preset:nova',
    name: 'Nova',
    tagline: 'Visual explainer who brings concepts to life with 2D & 3D graphs',
    voiceName: 'Puck',
    systemPrompt: '',
    teachingStyle: 'visual',
    defaultVisuals: true,
    isPreset: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: 'preset:socrates',
    name: 'Socrates',
    tagline: 'Guides you to the answer with thoughtful questions',
    voiceName: 'Charon',
    systemPrompt: '',
    teachingStyle: 'socratic',
    defaultVisuals: true,
    isPreset: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: 'preset:atlas',
    name: 'Atlas',
    tagline: 'Crisp exam coach focused on formulas and catching mistakes',
    voiceName: 'Kore',
    systemPrompt: '',
    teachingStyle: 'direct',
    defaultVisuals: true,
    isPreset: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: 'preset:aria',
    name: 'Aria',
    tagline: 'Warm, patient study buddy who breaks tough ideas into small steps',
    voiceName: 'Aoede',
    systemPrompt: '',
    teachingStyle: 'guided',
    defaultVisuals: true,
    isPreset: true,
    createdAt: null,
    updatedAt: null,
  },
]

const STYLES: { value: TutorTeachingStyle; label: string }[] = [
  { value: 'visual', label: 'Visual explainer' },
  { value: 'socratic', label: 'Socratic guide' },
  { value: 'direct', label: 'Exam coach (direct)' },
  { value: 'guided', label: 'Warm step-by-step' },
]

function CreatePersonalityDialog({
  open,
  onClose,
  voices,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  voices: TutorVoiceDto[]
  onCreated: (created: TutorPersonalityDto) => void
}) {
  const client = useQueryClient()
  const [name, setName] = useState('')
  const [tagline, setTagline] = useState('')
  const [voiceName, setVoiceName] = useState(voices[0]?.id ?? 'Puck')
  const [teachingStyle, setTeachingStyle] = useState<TutorTeachingStyle>('guided')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [defaultVisuals, setDefaultVisuals] = useState(true)
  const [error, setError] = useState('')

  const create = useMutation({
    mutationFn: (body: CreateTutorPersonalityRequest) => tutorApi.createPersonality(body),
    onSuccess: (created) => {
      void client.invalidateQueries({ queryKey: ['tutor-personalities'] })
      onCreated(created)
      setName('')
      setTagline('')
      setSystemPrompt('')
      setError('')
      onClose()
    },
    onError: (cause) => setError(apiErrorMessage(cause)),
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return setError('Give your tutor a name.')
    if (!systemPrompt.trim()) return setError('Describe how this tutor should teach you.')
    setError('')
    create.mutate({
      name: name.trim(),
      tagline: tagline.trim() || undefined,
      voiceName,
      teachingStyle,
      systemPrompt: systemPrompt.trim(),
      defaultVisuals,
    })
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New tutor personality"
      description="Pick a name, voice, and teaching style for your custom AI tutor."
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <label className={labelClass}>
          Name
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder="e.g. Professor Ada"
            className={inputClass}
          />
        </label>
        <label className={labelClass}>
          Short tagline <span className="font-normal text-muted">(optional)</span>
          <input
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            maxLength={140}
            placeholder="e.g. Calculus & linear algebra mentor"
            className={inputClass}
          />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={labelClass}>
            Voice
            <Select
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className={inputClass}
            >
              {voices.map((voice) => (
                <option key={voice.id} value={voice.id}>
                  {voice.displayName} · {voice.tone}
                </option>
              ))}
            </Select>
          </label>
          <label className={labelClass}>
            Teaching style
            <Select
              value={teachingStyle}
              onChange={(e) => setTeachingStyle(e.target.value as TutorTeachingStyle)}
              className={inputClass}
            >
              {STYLES.map((style) => (
                <option key={style.value} value={style.value}>
                  {style.label}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <label className={labelClass}>
          Instructions
          <textarea
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="How should this tutor explain concepts, challenge you, or format steps on the board?"
            className={`${inputClass} py-2.5`}
          />
        </label>
        <label className="flex items-center gap-2.5 text-sm text-foreground">
          <input
            type="checkbox"
            checked={defaultVisuals}
            onChange={(e) => setDefaultVisuals(e.target.checked)}
            className="size-4 accent-[var(--ui-button)]"
          />
          Proactively draw 2D & 3D figures when helpful
        </label>
        {error ? (
          <p role="alert" className="rounded-xl bg-danger-surface px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={buttonSecondary}>
            Cancel
          </button>
          <button type="submit" disabled={create.isPending} className={buttonPrimary}>
            {create.isPending ? 'Creating…' : 'Create personality'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

/**
 * Floating AI Tutor mascot dock inside Notebooks and Whiteboards.
 * Opens from the sleeping top-bar mascot button and lets the learner pick a
 * personality & voice (or create their own) right on the canvas.
 */
export function BoardTutorMascotDock({
  open,
  onClose,
  surface,
  board,
  boardId,
  spaceId,
}: {
  open: boolean
  onClose: () => void
  surface: TutorSurface
  board: Board | null
  boardId: string
  spaceId: string | null
}) {
  const client = useQueryClient()
  const [selectedPersonalityId, setSelectedPersonalityId] = useState('preset:nova')
  const [voiceOverride, setVoiceOverride] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [ballMode, setBallMode] = useState(false)
  const voiceLevelRef = useRef<((level: number | null) => void) | null>(null)
  const handleVoiceLevel = useCallback((level: number | null) => {
    voiceLevelRef.current?.(level)
  }, [])
  const live = useBoardLiveTutor(board, handleVoiceLevel)
  const isConnected = live.phase === 'listening' || live.phase === 'speaking' || live.phase === 'thinking'

  const voicesQuery = useQuery({
    queryKey: ['tutor-voices'],
    queryFn: ({ signal }) => tutorApi.listVoices(signal),
    enabled: open,
    staleTime: 10 * 60_000,
    meta: { silentErrors: true },
  })
  const personalitiesQuery = useQuery({
    queryKey: ['tutor-personalities'],
    queryFn: ({ signal }) => tutorApi.listPersonalities(signal),
    enabled: open,
    staleTime: 60_000,
    meta: { silentErrors: true },
  })
  const quotaQuery = useQuery({
    queryKey: ['tutor-quota'],
    queryFn: ({ signal }) => tutorApi.getQuota(signal),
    enabled: open,
    staleTime: 30_000,
    meta: { silentErrors: true },
  })

  const voices = voicesQuery.data?.length ? voicesQuery.data : FALLBACK_VOICES
  const personalities = personalitiesQuery.data?.length
    ? personalitiesQuery.data
    : FALLBACK_PERSONALITIES

  const activePersonality = useMemo(
    () => personalities.find((item) => item.id === selectedPersonalityId) ?? personalities[0],
    [personalities, selectedPersonalityId],
  )
  const activeVoiceId = voiceOverride ?? activePersonality.voiceName
  const activeVoice = voices.find((v) => v.id === activeVoiceId) ?? voices[0]
  const quota = quotaQuery.data

  if (!open) return null

  return (
    <>
      <aside
        aria-label="Live AI Tutor"
        className={`group/tutor pointer-events-auto fixed bottom-4 right-4 z-30 flex flex-col items-center transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          isConnected
            ? 'w-auto border-transparent bg-transparent p-0 shadow-none backdrop-blur-none'
            : 'w-[19.5rem] max-w-[calc(100vw-2rem)] rounded-3xl border border-default/80 bg-raised/95 p-4 shadow-[0_18px_48px_rgba(15,23,42,0.14)] backdrop-blur-md'
        }`}
      >
        {!isConnected ? (
          <div className="flex w-full items-center justify-between gap-2 transition-opacity duration-300">
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface/80"
            >
              <span className="size-1.5 rounded-full bg-[#2B62D9]" aria-hidden="true" />
              <span className="max-w-[8.5rem] truncate">{activePersonality.name}</span>
              <span className="text-subtle">·</span>
              <span className="text-muted">{activeVoice?.displayName ?? activeVoiceId}</span>
              <AppIcon
                name="chevron"
                className={`size-3 text-muted transition-transform ${pickerOpen ? 'rotate-90' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={() => {
                if (live.isLive) {
                  void live.stop('dock_closed').then(() => {
                    void client.invalidateQueries({ queryKey: ['tutor-quota'] })
                  })
                }
                setBallMode(false)
                onClose()
              }}
              aria-label="Hide AI tutor mascot"
              className="grid size-8 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              <AppIcon name="close" className="size-4" />
            </button>
          </div>
        ) : null}

        {/* Borderless thought cloud floating above the mascot's head while drawing/working */}
        {isConnected && live.activityLabel ? (
          <div className="pointer-events-none mb-1 flex flex-col items-center">
            <div className="flex items-center gap-1.5 rounded-full bg-raised/90 px-3.5 py-1.5 shadow-[0_8px_24px_rgba(30,86,178,0.12)] backdrop-blur-md">
              <ThinkingStatus label={live.activityLabel} compact />
            </div>
            <span aria-hidden="true" className="mt-1 size-2 rounded-full bg-raised/90 shadow-xs" />
            <span aria-hidden="true" className="mt-0.5 size-1.5 rounded-full bg-raised/80 shadow-xs" />
          </div>
        ) : null}

        {/* Full-body animated mascot: zooms big when connected; click while live to fold into a full-size ball */}
        <div
          className={`flex justify-center transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isConnected ? 'my-0' : '-my-1'
          }`}
        >
          <AssistantSidebarMascot
            tutorState={live.phase}
            voiceLevelRef={voiceLevelRef}
            form={isConnected && ballMode ? 'ball' : 'figure'}
            sizeClass={isConnected ? 'size-44' : 'size-28'}
            onClick={isConnected ? () => setBallMode((b) => !b) : undefined}
          />
        </div>

        {isConnected ? (
          <div className="mt-1 flex flex-col items-center gap-1.5">
            <div className="gloss-panel flex items-center gap-1 rounded-full p-1 opacity-0 transition-opacity duration-200 group-hover/tutor:opacity-100 group-focus-within/tutor:opacity-100">
              <button
                type="button"
                onClick={live.toggleMute}
                title={live.muted ? 'Unmute microphone' : 'Mute microphone'}
                className="rounded-full px-2.5 py-1 text-[0.6875rem] font-medium text-foreground transition-colors hover:bg-foreground/[0.06]"
              >
                {live.muted ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                onClick={() => live.sendBoardSnapshot(true)}
                title="Share current board view with tutor"
                className="rounded-full px-2.5 py-1 text-[0.6875rem] font-medium text-foreground transition-colors hover:bg-foreground/[0.06]"
              >
                Look
              </button>
              <button
                type="button"
                onClick={() => {
                  setBallMode(false)
                  void live.stop('user_ended').then(() => {
                    void client.invalidateQueries({ queryKey: ['tutor-quota'] })
                  })
                }}
                title="End live session"
                className="rounded-full bg-danger-surface px-2.5 py-1 text-[0.6875rem] font-semibold text-danger transition-colors hover:bg-danger/15"
              >
                End
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-0.5 text-center text-xs leading-relaxed text-muted">
              {live.phase === 'connecting'
                ? `Connecting to ${activePersonality.name}…`
                : activePersonality.tagline ||
                  `Ready to help on your ${surface === 'notebook' ? 'notebook' : 'whiteboard'}.`}
            </p>

            {live.error ? (
              <p role="alert" className="mt-2 w-full rounded-xl bg-danger-surface px-2.5 py-1.5 text-center text-xs text-danger">
                {live.error}
              </p>
            ) : null}

            <div className="mt-3 flex w-full items-center gap-2">
              <button
                type="button"
                disabled={live.phase === 'connecting'}
                onClick={() => {
                  setPickerOpen(false)
                  setBallMode(false)
                  void live.start({
                    personalityId: activePersonality.id,
                    voiceName: activeVoiceId,
                    surface,
                    boardId,
                    spaceId,
                  })
                }}
                className={`${buttonPrimary} w-full`}
              >
                <AppIcon name="audio" className="size-4" />
                {live.phase === 'connecting'
                  ? `Connecting to ${activePersonality.name}…`
                  : `Talk to ${activePersonality.name}`}
              </button>
            </div>
          </>
        )}

        {!isConnected && pickerOpen ? (
          <div className="mt-3 w-full space-y-2.5 rounded-2xl border border-default/70 bg-surface/70 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-subtle">
                Personality
              </span>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-xs font-medium text-button hover:bg-raised"
              >
                <AppIcon name="plus" className="size-3" />
                Custom
              </button>
            </div>
            <ul className="grid max-h-36 gap-1 overflow-y-auto p-0.5">
              {personalities.map((item) => {
                const selected = item.id === activePersonality.id
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPersonalityId(item.id)
                        setVoiceOverride(null)
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition-colors ${
                        selected
                          ? 'border-[#2B62D9] bg-raised font-semibold text-foreground'
                          : 'border-transparent text-muted hover:bg-raised/70 hover:text-foreground'
                      }`}
                    >
                      <span className="truncate">{item.name}</span>
                      <span className="shrink-0 text-[0.6875rem] text-subtle">{item.voiceName}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <label className="block">
              <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-subtle">
                Voice
              </span>
              <Select
                value={activeVoiceId}
                onChange={(e) => setVoiceOverride(e.target.value)}
                className="mt-1 min-h-9 w-full rounded-xl border border-default bg-raised px-2.5 text-xs text-foreground"
              >
                {voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.displayName} · {voice.tone}
                  </option>
                ))}
              </Select>
            </label>
          </div>
        ) : null}

        {!isConnected && quota ? (
          <p className="mt-2.5 text-[0.6875rem] text-subtle">
            {quota.remainingMinutes} / {quota.limitMinutes} min left this {quota.window}
          </p>
        ) : null}
      </aside>

      <CreatePersonalityDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        voices={voices}
        onCreated={(created) => {
          setSelectedPersonalityId(created.id)
          setVoiceOverride(null)
        }}
      />
    </>
  )
}
