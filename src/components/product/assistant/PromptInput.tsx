'use client'

// Adapted from beui.dev/components/agents/prompt-input on the app's tokens: auto-growing textarea,
// Enter to send (Shift+Enter for a new line, ignored mid-IME), a "+" menu of actions, and a send
// button that becomes stop while a request runs. The model picker is replaced by `leadingAction`
// (the scope pill), since the server picks the model.

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type FormEvent, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { aiApi } from '@/lib/api/ai'
import { AppIcon, type IconName } from '../AppIcon'

export type PromptAction = { value: string; label: ReactNode; description?: ReactNode; icon?: IconName; disabled?: boolean }

/** Removes the @ at `trigger` when it is still there: it opened the menu, so it is never question text. */
function takeTrigger(text: string, trigger: number) {
  return text[trigger] === '@' ? text.slice(0, trigger) + text.slice(trigger + 1) : text
}

const COPIED_STYLE = ['font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'line-height', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'box-sizing', 'word-break', 'overflow-wrap', 'tab-size']

/**
 * Where the character at `upto` sits inside the field, via a hidden mirror with the same text
 * metrics. Anchors the @-menu at the trigger; a few pixels off is fine.
 */
function caretOffset(field: HTMLTextAreaElement, upto: number) {
  const mirror = document.createElement('div')
  const style = window.getComputedStyle(field)
  for (const property of COPIED_STYLE) mirror.style.setProperty(property, style.getPropertyValue(property))
  mirror.style.setProperty('position', 'absolute')
  mirror.style.setProperty('visibility', 'hidden')
  mirror.style.setProperty('top', '0')
  mirror.style.setProperty('left', '0')
  mirror.style.setProperty('white-space', 'pre-wrap')
  mirror.style.setProperty('width', `${field.clientWidth}px`)
  mirror.textContent = field.value.slice(0, upto)
  const marker = document.createElement('span')
  marker.textContent = '\u200b'
  mirror.appendChild(marker)
  field.parentElement?.appendChild(mirror)
  const left = marker.offsetLeft
  const top = marker.offsetTop - field.scrollTop
  mirror.remove()
  return { left, top }
}

type PromptInputProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'defaultValue' | 'onChange' | 'onSubmit' | 'children'> & {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  actions?: PromptAction[]
  onAction?: (action: string) => void
  /** @-menu options: typing @ offers them at the caret, and a pick reports its value. */
  mentions?: PromptAction[]
  onMention?: (value: string) => void
  /** Called instead of inserting text when a paste exceeds `longPasteThreshold` characters. */
  onLongPaste?: (text: string) => void
  /** Called when one or more image files are pasted or dropped into the composer. */
  onImageFiles?: (files: File[]) => void
  /** Character threshold above which pasted text is intercepted by `onLongPaste` (default 1,500). */
  longPasteThreshold?: number
  onSubmit?: (value: string) => void
  /** Send becomes stop. */
  loading?: boolean
  onStop?: () => void
  minRows?: number
  maxRows?: number
  leadingAction?: ReactNode
  /** Shown above the text, e.g. the active mode chip. */
  header?: ReactNode
  /** Lets an empty box send (a chip in the header carries the request). */
  allowEmpty?: boolean
  /** Why sending is blocked, announced and shown under the field. */
  hint?: ReactNode
  canSubmit?: boolean
  className?: string
}

const LINE = 24

interface BrowserSpeechRecognitionAlternative {
  transcript: string
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean
  length: number
  [index: number]: BrowserSpeechRecognitionAlternative
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number
  results: {
    length: number
    [index: number]: BrowserSpeechRecognitionResult
  }
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string
}

interface BrowserSpeechRecognition {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

function pickRecorderMimeType(): { recorderMime: string; apiMime: 'audio/webm' | 'audio/mp4' | 'audio/ogg' | 'audio/wav' } {
  if (typeof MediaRecorder === 'undefined') {
    return { recorderMime: '', apiMime: 'audio/webm' }
  }
  const candidates: Array<{ recorderMime: string; apiMime: 'audio/webm' | 'audio/mp4' | 'audio/ogg' }> = [
    { recorderMime: 'audio/webm;codecs=opus', apiMime: 'audio/webm' },
    { recorderMime: 'audio/webm', apiMime: 'audio/webm' },
    { recorderMime: 'audio/mp4', apiMime: 'audio/mp4' },
    { recorderMime: 'audio/ogg;codecs=opus', apiMime: 'audio/ogg' },
  ]
  for (const c of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(c.recorderMime)) {
      return c
    }
  }
  return { recorderMime: '', apiMime: 'audio/webm' }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read audio'))
    reader.readAsDataURL(blob)
  })
}

/** Coral-red circle with 3 live-animated white vertical pill bars matching the speaking wave indicator. */
function SpeakingWaveGlyph({ levels, transcribing }: { levels: readonly [number, number, number]; transcribing: boolean }) {
  const [h0, h1, h2] = levels
  return (
    <span
      data-speech-wave="true"
      aria-hidden="true"
      style={{ backgroundColor: '#D9534F' }}
      className={`inline-flex size-9 items-center justify-center rounded-full shadow-sm ${transcribing ? 'opacity-80 animate-pulse' : ''}`}
    >
      <svg viewBox="0 0 24 24" className="size-5 overflow-visible" fill="#FFFFFF">
        <rect x="4.5" y={12 - h0 / 2} width="3.4" height={h0} rx="1.7" style={{ transition: 'height 75ms ease-out, y 75ms ease-out' }} />
        <rect x="10.3" y={12 - h1 / 2} width="3.4" height={h1} rx="1.7" style={{ transition: 'height 75ms ease-out, y 75ms ease-out' }} />
        <rect x="16.1" y={12 - h2 / 2} width="3.4" height={h2} rx="1.7" style={{ transition: 'height 75ms ease-out, y 75ms ease-out' }} />
      </svg>
    </span>
  )
}

export function PromptInput({ value, defaultValue = '', onValueChange, actions = [], onAction, mentions = [], onMention, onLongPaste, onImageFiles, longPasteThreshold = 1_500, onSubmit, loading = false, onStop, minRows = 1, maxRows = 8, leadingAction, header, hint, canSubmit: allowed = true, allowEmpty = false, className = '', disabled, placeholder = 'Ask about your notes…', 'aria-label': ariaLabel = 'Message', onKeyDown, onPaste, ...textareaProps }: PromptInputProps) {
  const textarea = useRef<HTMLTextAreaElement>(null)
  const measure = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const speechWsRef = useRef<WebSocket | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const waveRafRef = useRef<number | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const speechBaseRef = useRef('')
  const speechFinalizedRef = useRef('')
  const speechStreamActiveRef = useRef(false)
  const menuId = useId()
  const mentionId = useId()
  const hintId = useId()
  const [internal, setInternal] = useState(defaultValue)
  const [menuOpen, setMenuOpen] = useState(false)
  const [speechSupported, setSpeechSupported] = useState(false)
  const [listening, setListening] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [waveLevels, setWaveLevels] = useState<[number, number, number]>([7, 13, 7])
  const [speechError, setSpeechError] = useState<string | null>(null)
  /** The open @-menu: the trigger's index in the text, the highlighted option, and its anchor. */
  const [mention, setMention] = useState<{ trigger: number; index: number; left: number; bottom: number | '100%' } | null>(null)
  const pendingCaret = useRef<number | null>(null)
  const current = value ?? internal
  const canSubmit = (allowEmpty || Boolean(current.trim())) && allowed && !disabled && !loading

  const stopAudioMeter = useCallback(() => {
    if (waveRafRef.current !== null) {
      cancelAnimationFrame(waveRafRef.current)
      waveRafRef.current = null
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {})
      audioCtxRef.current = null
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) track.stop()
      mediaStreamRef.current = null
    }
    setWaveLevels([7, 13, 7])
  }, [])

  useEffect(() => {
    const canRecord = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined'
    setSpeechSupported(canRecord || Boolean(getSpeechRecognitionCtor()))
    return () => {
      try {
        recognitionRef.current?.abort()
      } catch {
        // Ignore teardown errors
      }
      recognitionRef.current = null
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop()
        }
      } catch {
        // Ignore teardown errors
      }
      recorderRef.current = null
      try {
        speechWsRef.current?.close()
      } catch {
        // Ignore teardown errors
      }
      speechWsRef.current = null
      stopAudioMeter()
    }
  }, [stopAudioMeter])

  const stopDictation = useCallback(() => {
    const rec = recognitionRef.current
    recognitionRef.current = null
    if (rec) {
      try {
        rec.stop()
      } catch {
        // Ignore already-stopped errors
      }
    }
    const ws = speechWsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'finalize' }))
      } catch {
        // Ignore send errors
      }
      window.setTimeout(() => {
        if (speechWsRef.current === ws) {
          speechWsRef.current = null
          try { ws.close(1000) } catch { /* ignore */ }
        }
      }, 650)
    } else if (ws) {
      speechWsRef.current = null
      try { ws.close(1000) } catch { /* ignore */ }
    }
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        // Ignore already-stopped errors
      }
    } else {
      stopAudioMeter()
    }
    setListening(false)
  }, [stopAudioMeter])

  useEffect(() => {
    if ((disabled || loading) && listening) {
      stopDictation()
    }
  }, [disabled, loading, listening, stopDictation])

  // The caret to restore after the @-menu rewrites the text (it always consumes its trigger @).
  // Every strip verifies the @ is still at the trigger, so a stale menu can never eat typed text.
  useLayoutEffect(() => {
    if (pendingCaret.current === null) return
    const at = pendingCaret.current
    pendingCaret.current = null
    textarea.current?.setSelectionRange(at, at)
  }, [current])

  const resize = useCallback(() => {
    const field = textarea.current
    const box = measure.current
    if (!field || !box) return
    const height = `${Math.min(Math.max(box.scrollHeight, minRows * LINE), maxRows * LINE)}px`
    if (field.style.height !== height) field.style.height = height
  }, [minRows, maxRows])
  useLayoutEffect(resize, [resize, current])
  useEffect(() => {
    const field = textarea.current
    if (!field || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(resize)
    observer.observe(field)
    return () => observer.disconnect()
  }, [resize])

  useEffect(() => {
    if (!menuOpen) return
    const onPointer = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false) }
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setMenuOpen(false); menuRef.current?.querySelector<HTMLButtonElement>('[aria-haspopup]')?.focus() } }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey, true)
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus()
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey, true) }
  }, [menuOpen])

  function setValue(next: string) { if (value === undefined) setInternal(next); onValueChange?.(next) }

  function startBrowserFallbackDictation() {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setSpeechError('Voice input is not supported in this browser.')
      return
    }
    const base = current.trimEnd()
    speechBaseRef.current = base
    const rec = new Ctor()
    rec.continuous = true
    rec.interimResults = true
    rec.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US'
    rec.onresult = (event) => {
      let transcript = ''
      for (let i = 0; i < event.results.length; i += 1) {
        const piece = event.results[i]?.[0]?.transcript ?? ''
        if (piece) transcript += piece
      }
      const clean = transcript.trimStart()
      const prefix = speechBaseRef.current
      setValue(prefix && clean ? `${prefix} ${clean}` : (prefix || clean))
    }
    rec.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setSpeechError('Microphone permission denied. Allow mic access to dictate.')
      } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
        setSpeechError('Voice input paused. Click the mic to try again.')
      }
      setListening(false)
      recognitionRef.current = null
    }
    rec.onend = () => {
      setListening(false)
      recognitionRef.current = null
    }
    recognitionRef.current = rec
    setListening(true)
    try {
      rec.start()
    } catch {
      setListening(false)
      recognitionRef.current = null
      setSpeechError('Could not start voice input.')
    }
  }

  async function toggleDictation() {
    if (transcribing) return
    if (listening) {
      stopDictation()
      return
    }
    setSpeechError(null)
    const canRecord = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined'
    if (!canRecord) {
      startBrowserFallbackDictation()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream
      speechBaseRef.current = current.trimEnd()
      speechFinalizedRef.current = ''
      speechStreamActiveRef.current = false
      chunksRef.current = []

      // Live audio analyser driving the 3 white pill bars inside the coral-red wave circle
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (AudioCtx) {
          const ctx = new AudioCtx()
          audioCtxRef.current = ctx
          const source = ctx.createMediaStreamSource(stream)
          const analyser = ctx.createAnalyser()
          analyser.fftSize = 64
          analyser.smoothingTimeConstant = 0.72
          source.connect(analyser)
          const bins = new Uint8Array(analyser.frequencyBinCount)
          const tick = () => {
            if (!mediaStreamRef.current) return
            analyser.getByteFrequencyData(bins)
            let sum = 0
            for (let i = 0; i < bins.length; i += 1) sum += bins[i]!
            const avg = sum / Math.max(1, bins.length)
            const norm = Math.min(1, avg / 95)
            const t = performance.now() / 180
            const sideA = Math.round(6 + norm * 8 + Math.sin(t) * 1.5)
            const center = Math.round(11 + norm * 10 + Math.cos(t * 1.2) * 1.8)
            const sideB = Math.round(6 + norm * 8 + Math.sin(t + 1.4) * 1.5)
            setWaveLevels([Math.max(5, Math.min(16, sideA)), Math.max(9, Math.min(20, center)), Math.max(5, Math.min(16, sideB))])
            waveRafRef.current = requestAnimationFrame(tick)
          }
          waveRafRef.current = requestAnimationFrame(tick)
        }
      } catch {
        // AudioContext optional; baseline wave still renders cleanly
      }

      // Try real-time Deepgram Nova-3 WebSocket streaming via single-use ticket first
      const lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : undefined
      let streamWs: WebSocket | null = null
      try {
        const { ticket, wsUrl } = await aiApi.speechStreamTicket({ language: lang })
        const ws = new WebSocket(`${wsUrl}?ticket=${encodeURIComponent(ticket)}`)
        ws.binaryType = 'arraybuffer'
        speechWsRef.current = ws
        streamWs = ws
        speechStreamActiveRef.current = true
        ws.onmessage = (msgEvent) => {
          try {
            const payload = JSON.parse(String(msgEvent.data)) as {
              type?: string
              text?: string
              isFinal?: boolean
              reason?: string
            }
            if (payload.type === 'transcript' && payload.text) {
              if (payload.isFinal) {
                speechFinalizedRef.current = speechFinalizedRef.current
                  ? `${speechFinalizedRef.current} ${payload.text}`
                  : payload.text
              }
              const liveText = payload.isFinal
                ? speechFinalizedRef.current
                : speechFinalizedRef.current
                  ? `${speechFinalizedRef.current} ${payload.text}`
                  : payload.text
              const prefix = speechBaseRef.current
              setValue(prefix ? `${prefix} ${liveText}` : liveText)
            } else if (payload.type === 'limit') {
              stopDictation()
            }
          } catch {
            // Ignore malformed messages
          }
        }
        ws.onerror = () => {
          // If WS fails before any live transcript arrives, fallback batch transcribe will run on stop
          if (!speechFinalizedRef.current) {
            speechStreamActiveRef.current = false
          }
        }
        ws.onclose = () => {
          if (speechWsRef.current === ws) speechWsRef.current = null
        }
      } catch {
        // Fall back seamlessly to batch Deepgram transcription on stop
        speechStreamActiveRef.current = false
      }

      const { recorderMime, apiMime } = pickRecorderMimeType()
      const recorder = recorderMime ? new MediaRecorder(stream, { mimeType: recorderMime }) : new MediaRecorder(stream)
      recorderRef.current = recorder
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data)
          if (streamWs && streamWs.readyState === WebSocket.OPEN) {
            void event.data.arrayBuffer().then((buf) => {
              if (streamWs && streamWs.readyState === WebSocket.OPEN && buf.byteLength > 0 && buf.byteLength <= 64 * 1024) {
                streamWs.send(buf)
              }
            })
          }
        }
      }
      recorder.onstop = () => {
        recorderRef.current = null
        stopAudioMeter()
        const hadLiveStream = speechStreamActiveRef.current
        const blob = new Blob(chunksRef.current, { type: apiMime })
        chunksRef.current = []
        if (hadLiveStream) {
          textarea.current?.focus({ preventScroll: true })
          return
        }
        if (blob.size < 256) return
        setTranscribing(true)
        void (async () => {
          try {
            const audioBase64 = await blobToBase64(blob)
            const result = await aiApi.transcribeSpeech({ audioBase64, mimeType: apiMime, language: lang })
            const clean = result.transcript.trim()
            if (clean) {
              const prefix = speechBaseRef.current
              setValue(prefix ? `${prefix} ${clean}` : clean)
              textarea.current?.focus({ preventScroll: true })
            }
          } catch {
            setSpeechError('Could not transcribe audio. Try speaking again.')
          } finally {
            setTranscribing(false)
          }
        })()
      }
      recorder.start(250)
      setListening(true)
    } catch (err) {
      stopAudioMeter()
      const name = err instanceof Error ? err.name : ''
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setSpeechError('Microphone permission denied. Allow mic access to dictate.')
      } else {
        startBrowserFallbackDictation()
      }
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (listening) stopDictation()
    setMention(null)
    const prompt = current.trim()
    if (!canSubmit) return
    onSubmit?.(prompt)
    if (value === undefined) setInternal('')
    textarea.current?.focus({ preventScroll: true })
  }

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const next = event.target.value
    // A change event's native event is typed as Event (only keyboard events promise isComposing).
    if ('isComposing' in event.nativeEvent && event.nativeEvent.isComposing === true) {
      if (mention) { setMention(null); setValue(takeTrigger(next, mention.trigger)) }
      else setValue(next)
      return
    }
    const caret = event.target.selectionStart ?? next.length
    if (mention) {
      // Any edit while the menu is open dismisses it — and the trigger @ with it, so it never submits.
      const trigger = mention.trigger
      setMention(null)
      pendingCaret.current = next[trigger] === '@' && caret > trigger ? caret - 1 : caret
      setValue(takeTrigger(next, trigger))
      return
    }
    setValue(next)
    // @ at the start or after whitespace opens the menu; a mid-word @ (an email address) stays text.
    const at = caret - 1
    if (!mentions.length || at < 0 || next[at] !== '@' || (at > 0 && !/\s/.test(next[at - 1]))) return
    const field = textarea.current
    const wrap = wrapRef.current
    let left = 4
    let bottom: number | '100%' = '100%'
    if (field && wrap) {
      const caretPos = caretOffset(field, at)
      left = Math.min(Math.max(caretPos.left - 2, 4), Math.max(4, wrap.clientWidth - 260))
      bottom = wrap.clientHeight - caretPos.top + 6
    }
    setMention({ trigger: at, index: 0, left, bottom })
  }

  function pickMention(index: number) {
    const action = mentions[index]
    const trigger = mention?.trigger ?? -1
    if (!action || trigger < 0) return
    setMention(null)
    pendingCaret.current = trigger
    setValue(takeTrigger(current, trigger))
    onMention?.(action.value)
    textarea.current?.focus({ preventScroll: true })
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    onPaste?.(event)
    if (event.defaultPrevented) return
    if (onImageFiles && event.clipboardData) {
      const imageFiles: File[] = []
      for (const item of Array.from(event.clipboardData.items ?? [])) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) imageFiles.push(file)
        }
      }
      if (imageFiles.length > 0) {
        event.preventDefault()
        onImageFiles(imageFiles)
        return
      }
    }
    if (!onLongPaste) return
    const pasted = event.clipboardData?.getData('text/plain') ?? ''
    if (pasted.length >= longPasteThreshold) {
      event.preventDefault()
      onLongPaste(pasted)
    }
  }

  function handleBlur() {
    if (!mention) return
    setMention(null)
    setValue(takeTrigger(current, mention.trigger))
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    onKeyDown?.(event)
    if (mention && !event.defaultPrevented) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        setMention({ ...mention, index: (mention.index + step + mentions.length) % mentions.length })
        return
      }
      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
        event.preventDefault()
        pickMention(mention.index)
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setMention(null)
        pendingCaret.current = mention.trigger
        setValue(takeTrigger(current, mention.trigger))
        return
      }
    }
    if (event.defaultPrevented || event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    submit()
  }

  function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])]
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
  }

  return <form onSubmit={submit} className={`relative w-full rounded-2xl border border-default bg-raised p-2 shadow-sm transition-[border-color,box-shadow] focus-within:border-strong focus-within:ring-4 focus-within:ring-button/10 motion-reduce:transition-none ${disabled ? 'opacity-60' : ''} ${className}`}>
    {header}
    <div ref={wrapRef} className="relative">
      {/* Mirror of the text used to measure the wrapped height. */}
      <div ref={measure} aria-hidden="true" className="pointer-events-none invisible absolute inset-x-0 top-0 whitespace-pre-wrap break-words px-2 py-1.5 text-base leading-6 sm:text-[0.9375rem]">{`${current}​`}</div>
      <textarea ref={textarea} value={current} disabled={disabled} placeholder={placeholder} aria-label={ariaLabel} aria-describedby={hint ? hintId : undefined} role={mention ? 'combobox' : undefined} aria-expanded={mention ? true : undefined} aria-controls={mention ? mentionId : undefined} aria-activedescendant={mention ? `${mentionId}-${mention.index}` : undefined} rows={minRows} {...textareaProps}
        onChange={handleChange} onKeyDown={handleKeyDown} onBlur={handleBlur} onPaste={handlePaste}
        // The form draws the focus ring, so the field drops its own outline.
        className="block w-full resize-none overflow-y-auto bg-transparent px-2 py-1.5 text-base leading-6 text-foreground outline-none placeholder:text-subtle focus-visible:outline-none sm:text-[0.9375rem]" />
      {mention && mentions.length ? <div id={mentionId} role="listbox" aria-label="Search scope" style={{ left: mention.left, bottom: mention.bottom }}
        className={`absolute z-30 w-64 max-w-[calc(100%-0.5rem)] origin-bottom-left animate-[menu-in_160ms_ease-out] rounded-xl gloss-panel p-1.5 motion-reduce:animate-none ${mention.bottom === '100%' ? 'mb-2' : ''}`}>
        {mentions.map((item, index) => <button key={item.value} type="button" role="option" tabIndex={-1} id={`${mentionId}-${index}`} aria-selected={index === mention.index}
          onMouseDown={(event) => { event.preventDefault(); pickMention(index) }}
          onMouseMove={() => { if (mention.index !== index) setMention({ ...mention, index }) }}
          className={`flex min-h-11 w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors hover:bg-surface ${index === mention.index ? 'bg-surface' : ''}`}>
          {item.icon ? <AppIcon name={item.icon} className="mt-0.5 size-4 shrink-0 text-muted" /> : null}
          <span className="min-w-0"><span className="block text-sm text-foreground">{item.label}</span>{item.description ? <span className="mt-0.5 block text-xs leading-4 text-muted">{item.description}</span> : null}</span>
        </button>)}
      </div> : null}
    </div>
    {hint || speechError ? (
      <p id={hintId} className={`px-2 pb-1 text-xs ${speechError ? 'text-danger' : 'text-muted'}`}>
        {speechError ?? hint}
      </p>
    ) : null}
    <div className="mt-1 flex min-w-0 items-center gap-1">
      {actions.length ? <div ref={menuRef} className="relative shrink-0">
        <button type="button" aria-haspopup="menu" aria-expanded={menuOpen} aria-controls={menuId} aria-label="More options" disabled={disabled || loading} onClick={() => setMenuOpen((open) => !open)}
          className="grid size-11 place-items-center rounded-xl text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-50">
          <AppIcon name="plus" className={`size-5 transition-transform duration-200 motion-reduce:transition-none ${menuOpen ? 'rotate-45' : ''}`} />
        </button>
        {menuOpen ? <div id={menuId} role="menu" aria-label="Options" onKeyDown={onMenuKey}
          className="absolute bottom-full left-0 z-30 mb-2 w-64 max-w-[calc(100vw-3rem)] origin-bottom-left animate-[menu-in_160ms_ease-out] rounded-xl gloss-panel p-1.5 motion-reduce:animate-none">
          {actions.map((action) => <button key={action.value} type="button" role="menuitem" disabled={action.disabled} onClick={() => { onAction?.(action.value); setMenuOpen(false); textarea.current?.focus() }}
            className="flex min-h-11 w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors hover:bg-surface focus-visible:bg-surface disabled:pointer-events-none disabled:opacity-50">
            {action.icon ? <AppIcon name={action.icon} className="mt-0.5 size-4 shrink-0 text-muted" /> : null}
            <span className="min-w-0"><span className="block text-sm text-foreground">{action.label}</span>{action.description ? <span className="mt-0.5 block text-xs leading-4 text-muted">{action.description}</span> : null}</span>
          </button>)}
        </div> : null}
      </div> : null}
      <div className="flex min-w-0 flex-1 items-center gap-1">{leadingAction}</div>
      {speechSupported ? (
        <button
          type="button"
          data-speech-dictation-btn="true"
          data-speech-state={transcribing ? 'transcribing' : listening ? 'listening' : 'idle'}
          disabled={disabled || loading || transcribing}
          aria-pressed={listening}
          aria-label={transcribing ? 'Transcribing voice input' : listening ? 'Stop voice input' : 'Speak to type'}
          title={transcribing ? 'Transcribing…' : listening ? 'Click to stop & transcribe' : 'Voice input (Deepgram)'}
          onClick={() => void toggleDictation()}
          className={`grid size-11 shrink-0 place-items-center rounded-xl transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
            listening || transcribing
              ? ''
              : 'text-muted hover:bg-surface hover:text-foreground'
          }`}
        >
          {listening || transcribing ? (
            <SpeakingWaveGlyph levels={waveLevels} transcribing={transcribing} />
          ) : (
            <AppIcon name="mic" className="size-5" />
          )}
        </button>
      ) : null}
      <button type={loading ? 'button' : 'submit'} disabled={loading ? !onStop : !canSubmit} aria-label={loading ? 'Stop' : 'Send'} onClick={loading ? onStop : undefined}
        className={`grid size-11 shrink-0 place-items-center rounded-xl text-inverse transition-[background-color,opacity,scale] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none ${
          loading ? 'bg-danger hover:bg-danger/90' : 'bg-button hover:bg-button-hover'
        }`}>
        <span key={loading ? 'stop' : 'send'} className="grid animate-[icon-swap_180ms_ease-out] place-items-center motion-reduce:animate-none">
          <AppIcon name={loading ? 'stop' : 'arrowUp'} className="size-5" strokeWidth={2} />
        </span>
      </button>
    </div>
  </form>
}
