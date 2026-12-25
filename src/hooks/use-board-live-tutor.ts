'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  alignShapes,
  copySelection,
  deleteShapes,
  distributeShapes,
  flipShapes,
  groupShapes,
  layoutBox,
  orderShapes,
  pasteData,
  patchShapes,
  pickInBox,
  setLocked,
  styleShapes,
  translateShapes,
  ungroupShapes,
  type AlignHow,
  type Board,
  type Place,
  type ShapeRecord,
  type Side,
} from '@incantly/board'
import { parseSlidersFromScript } from '@/components/product/workspace/figureModel'
import { apiErrorMessage } from '@/lib/api/errors'
import { tutorApi, type TutorSurface } from '@/lib/api/tutor'
import { apply3DCameraToScript, type Camera3DViewId } from '@/lib/board-3d-camera'
import {
  getLatexMeta,
  insertLatexImage,
  latexToReadableUnicode,
  replaceLatexImageInPlace,
  splitBoardContentSegments,
} from '@/lib/board-math'

export type LiveTutorPhase = 'idle' | 'connecting' | 'listening' | 'speaking' | 'thinking'

interface GeminiToolCall {
  id: string
  name: string
  args?: Record<string, unknown>
}

interface StartOptions {
  personalityId: string
  voiceName: string
  surface: TutorSurface
  boardId: string
  spaceId: string | null
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64)
  const len = binary.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i)
  return new Int16Array(bytes.buffer)
}

function float32ToPcm16Base64(input: Float32Array, inputRate: number, targetRate = 16000): string {
  const ratio = inputRate / targetRate
  const length = Math.max(1, Math.floor(input.length / ratio))
  const pcm = new Int16Array(length)
  for (let i = 0; i < length; i++) {
    const sample = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)] ?? 0))
    pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff
  }
  return bytesToBase64(new Uint8Array(pcm.buffer))
}

function quickHash(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; i += 7) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `${value.length}:${hash >>> 0}`
}

function parseSide(raw: unknown): Side {
  if (raw === 'left' || raw === 'above' || raw === 'below' || raw === 'right') return raw
  return 'right'
}

function resolvePlace(nearId: unknown, side: unknown): Place {
  if (typeof nearId === 'string' && nearId.trim()) {
    return { near: nearId.trim(), side: parseSide(side) }
  }
  return 'free'
}

/** Inline AudioWorklet processor that emits ~20ms PCM chunks off the main thread. */
const MIC_WORKLET_SOURCE = `
class TutorMicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buf = [];
    this._len = 0;
    this._target = Math.max(256, Math.round(sampleRate * 0.02));
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    const copy = new Float32Array(ch.length);
    copy.set(ch);
    this._buf.push(copy);
    this._len += copy.length;
    if (this._len >= this._target) {
      const merged = new Float32Array(this._len);
      let off = 0;
      for (const part of this._buf) {
        merged.set(part, off);
        off += part.length;
      }
      this._buf = [];
      this._len = 0;
      this.port.postMessage(merged, [merged.buffer]);
    }
    return true;
  }
}
registerProcessor('tutor-mic-processor', TutorMicProcessor);
`

/**
 * Manages a direct browser <-> Gemini Live audio session for a Notebook or Whiteboard:
 * - Mints a single-use ephemeral token from `/v1/tutor/sessions` (with fast VAD)
 * - Streams 20ms 16 kHz mic PCM up via AudioWorklet and plays 24 kHz Gemini PCM down
 * - Executes local board tools (`read_board`, `write_to_board`, `draw_diagram`, `highlight_region`)
 *   directly in-browser (< 10ms, zero extra tokens) with exact relative placement & auto-grouping
 * - Runs `insert_figure_2d_3d` non-blockingly so voice never stalls while graphs render
 */
export function useBoardLiveTutor(
  board: Board | null,
  onVoiceLevel?: (level: number | null) => void,
) {
  const [phase, setPhase] = useState<LiveTutorPhase>('idle')
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activityLabel, setActivityLabel] = useState<string | null>(null)

  const boardRef = useRef<Board | null>(board)
  useEffect(() => {
    boardRef.current = board
  }, [board])

  const voiceLevelRef = useRef(onVoiceLevel)
  useEffect(() => {
    voiceLevelRef.current = onVoiceLevel
  }, [onVoiceLevel])

  const queryClient = useQueryClient()
  const wsRef = useRef<WebSocket | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const startedAtRef = useRef<number>(0)
  const setupCompletedRef = useRef(false)
  const mutedRef = useRef(false)
  const toolCallInFlightRef = useRef(0)
  const resumptionHandleRef = useRef<string | null>(null)
  const sliderAnimRafRef = useRef<number>(0)
  const userSnapTimerRef = useRef<number | null>(null)
  const agentMutatingRef = useRef(false)
  const micStreamRef = useRef<MediaStream | null>(null)
  const inputCtxRef = useRef<AudioContext | null>(null)
  const outputCtxRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const meterRafRef = useRef<number>(0)
  const nextPlayTimeRef = useRef(0)
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set())
  const lastSnapshotHashRef = useRef<string | null>(null)
  const statsRef = useRef({ snapshotCount: 0, inputTokens: 0, outputTokens: 0, imageTokens: 0 })

  const stopVoiceMeter = useCallback(() => {
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current)
      meterRafRef.current = 0
    }
    voiceLevelRef.current?.(null)
  }, [])

  const startVoiceMeter = useCallback(() => {
    if (meterRafRef.current) return
    const data = new Uint8Array(128)
    const tick = () => {
      const analyser = analyserRef.current
      if (!analyser || activeSourcesRef.current.size === 0) {
        meterRafRef.current = 0
        voiceLevelRef.current?.(0)
        return
      }
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128
        sum += v * v
      }
      const rms = Math.sqrt(sum / data.length)
      const level = Math.min(1, Math.pow(rms * 4.2, 0.85))
      voiceLevelRef.current?.(level)
      meterRafRef.current = requestAnimationFrame(tick)
    }
    meterRafRef.current = requestAnimationFrame(tick)
  }, [])

  const clearPlayback = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop()
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear()
    stopVoiceMeter()
    if (outputCtxRef.current) {
      nextPlayTimeRef.current = outputCtxRef.current.currentTime
    }
  }, [stopVoiceMeter])

  const playPcm24k = useCallback(
    (base64: string) => {
      const ctx = outputCtxRef.current
      if (!ctx) return
      if (ctx.state === 'suspended') void ctx.resume()
      const int16 = base64ToInt16(base64)
      const buffer = ctx.createBuffer(1, int16.length, 24000)
      const channel = buffer.getChannelData(0)
      for (let i = 0; i < int16.length; i++) {
        channel[i] = int16[i] / 0x8000
      }
      const source = ctx.createBufferSource()
      source.buffer = buffer
      if (analyserRef.current) {
        source.connect(analyserRef.current)
      } else {
        source.connect(ctx.destination)
      }
      const startAt = Math.max(ctx.currentTime + 0.008, nextPlayTimeRef.current)
      source.start(startAt)
      nextPlayTimeRef.current = startAt + buffer.duration
      activeSourcesRef.current.add(source)
      startVoiceMeter()
      source.onended = () => {
        activeSourcesRef.current.delete(source)
        if (activeSourcesRef.current.size === 0 && wsRef.current?.readyState === WebSocket.OPEN) {
          stopVoiceMeter()
          setPhase((current) => (current === 'speaking' ? 'listening' : current))
        }
      }
      setPhase('speaking')
    },
    [startVoiceMeter, stopVoiceMeter],
  )

  const sendBoardSnapshot = useCallback((force = false): boolean => {
    const ws = wsRef.current
    const currentBoard = boardRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN || !currentBoard || toolCallInFlightRef.current > 0) return false
    const pageId = currentBoard.core.pages.current
    if (!pageId) return false
    const pic = currentBoard.picture(pageId, { width: 768, height: 768 })
    if (!pic.ok) return false
    const dataUrl = pic.value
    const comma = dataUrl.indexOf(',')
    if (comma < 0) return false
    const rawHash = quickHash(dataUrl.slice(comma + 1))
    if (!force && rawHash === lastSnapshotHashRef.current) return false
    lastSnapshotHashRef.current = rawHash

    // Convert to compact JPEG and send via `realtimeInput.video` (never mix
    // legacy `mediaChunks` with `realtimeInput.audio`, which causes Gemini 1007).
    const img = new Image()
    img.onload = () => {
      if (wsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth || 768
      canvas.height = img.naturalHeight || 768
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0)
      const jpegUrl = canvas.toDataURL('image/jpeg', 0.78)
      const sep = jpegUrl.indexOf(',')
      if (sep < 0) return
      statsRef.current.snapshotCount += 1
      ws.send(
        JSON.stringify({
          realtimeInput: {
            video: { mimeType: 'image/jpeg', data: jpegUrl.slice(sep + 1) },
          },
        }),
      )
    }
    img.src = dataUrl
    return true
  }, [])

  /** Exact page bounding box for any shape or group on the board. */
  const getShapeBox = useCallback((currentBoard: Board, id: string) => {
    const rec = currentBoard.core.store.get(id) as ShapeRecord | undefined
    if (rec) {
      const box = layoutBox(currentBoard.core, rec)
      if (box) return { x: box.minX, y: box.minY, w: Math.max(1, box.maxX - box.minX), h: Math.max(1, box.maxY - box.minY) }
    }
    const read = currentBoard.agent.runner.read()
    const item = read.ok ? read.value.items.find((entry) => entry.id === id) : undefined
    if (item) {
      return { x: item.box[0], y: item.box[1], w: Math.max(1, item.box[2]), h: Math.max(1, item.box[3]) }
    }
    return null
  }, [])

  /** Position any shape (or its parent group) neatly beside `nearId` on `side` with collision avoidance. */
  const placeShapeNear = useCallback(
    (
      currentBoard: Board,
      itemId: string,
      nearId: string,
      side: Side,
      gap = 36,
      alignStart = false,
      avoidCollisions = true,
    ): boolean => {
      const targetBox = getShapeBox(currentBoard, nearId)
      const itemBox = getShapeBox(currentBoard, itemId)
      if (!targetBox || !itemBox) return false

      let nextX = targetBox.x + targetBox.w + gap
      let nextY = alignStart ? targetBox.y : targetBox.y + (targetBox.h - itemBox.h) / 2
      if (side === 'left') {
        nextX = targetBox.x - itemBox.w - gap
      } else if (side === 'above') {
        nextX = alignStart ? targetBox.x : targetBox.x + (targetBox.w - itemBox.w) / 2
        nextY = targetBox.y - itemBox.h - gap
      } else if (side === 'below') {
        nextX = alignStart ? targetBox.x : targetBox.x + (targetBox.w - itemBox.w) / 2
        nextY = targetBox.y + targetBox.h + gap
      }

      if (avoidCollisions) {
        const pageId = currentBoard.core.pages.current
        const obstacles: Array<{ x: number; y: number; w: number; h: number }> = []
        if (pageId) {
          for (const shape of currentBoard.core.store.shapesOn(pageId)) {
            if (shape.id === itemId || shape.parent === itemId || shape.id === nearId) continue
            const box = layoutBox(currentBoard.core, shape)
            if (!box) continue
            obstacles.push({
              x: box.minX,
              y: box.minY,
              w: Math.max(1, box.maxX - box.minX),
              h: Math.max(1, box.maxY - box.minY),
            })
          }
        }
        const pad = 22
        for (let attempt = 0; attempt < 12; attempt++) {
          const hit = obstacles.find(
            (o) =>
              nextX < o.x + o.w + pad &&
              nextX + itemBox.w + pad > o.x &&
              nextY < o.y + o.h + pad &&
              nextY + itemBox.h + pad > o.y,
          )
          if (!hit) break
          if (side === 'above') {
            nextY = hit.y - itemBox.h - pad - 8
          } else {
            nextY = hit.y + hit.h + pad + 8
          }
        }
      }

      const dx = nextX - itemBox.x
      const dy = nextY - itemBox.y
      const rec = currentBoard.core.store.get(itemId) as ShapeRecord | undefined
      if (rec?.kind === 'group') {
        translateShapes(currentBoard.core, [itemId], dx, dy)
      } else {
        patchShapes(currentBoard.core, new Map([[itemId, { x: (rec?.x ?? itemBox.x) + dx, y: (rec?.y ?? itemBox.y) + dy }]]))
      }
      currentBoard.view?.requestFrame()
      return true
    },
    [getShapeBox],
  )

  /** Local in-browser execution for spatial board ops (< 10ms, zero backend hop). */
  const runLocalBoardTool = useCallback(
    async (call: GeminiToolCall): Promise<Record<string, unknown> | null> => {
      const currentBoard = boardRef.current
      if (!currentBoard) return null
      const args = call.args ?? {}

      if (call.name === 'read_board') {
        const read = currentBoard.agent.runner.read()
        if (!read.ok) return { items: [] }
        const rawItems = read.value.items.slice(0, 30)
        const ys = rawItems.map((i) => i.box[1] + i.box[3] / 2)
        const xs = rawItems.map((i) => i.box[0] + i.box[2] / 2)
        const midY = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : 0
        const midX = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0
        const spanY = ys.length ? Math.max(...ys) - Math.min(...ys) : 0
        const spanX = xs.length ? Math.max(...xs) - Math.min(...xs) : 0

        return {
          page: read.value.page,
          items: rawItems.map((item) => {
            const rec = currentBoard.core.store.get(item.id) as
              | { props?: { script?: string }; meta?: Record<string, unknown> }
              | undefined
            const latex = getLatexMeta(rec)
            const sliders =
              item.kind === 'figure' && typeof rec?.props?.script === 'string'
                ? parseSlidersFromScript(rec.props.script).map((s) => ({
                    name: s.name,
                    value: s.value,
                    min: s.min,
                    max: s.max,
                  }))
                : undefined
            const cx = item.box[0] + item.box[2] / 2
            const cy = item.box[1] + item.box[3] / 2
            const vPos = spanY > 80 ? (cy < midY ? 'top' : 'bottom') : ''
            const hPos = spanX > 120 ? (cx < midX ? 'left' : 'right') : ''
            const position = [vPos, hPos].filter(Boolean).join('-') || 'center'
            return {
              id: item.id,
              kind: latex ? 'latex' : item.kind,
              position,
              box: item.box.map((n) => Math.round(n)),
              summary: (latex ? `LaTeX: ${latex}` : item.summary || item.text || '').slice(0, 100),
              ...(sliders && sliders.length > 0 ? { sliders } : {}),
            }
          }),
        }
      }

      if (call.name === 'write_to_board') {
        const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : ''
        const content = typeof args.content === 'string' ? args.content : ''
        const format = typeof args.format === 'string' ? args.format : 'markdown'
        if (!content) return { written: false }

        const nearId = typeof args.nearId === 'string' && args.nearId.trim() ? args.nearId.trim() : null
        const side = parseSide(args.side)
        let anchorId: string | null = nearId
        let anchorSide: Side = side
        let tightStack = false
        const createdIds: string[] = []

        const nextPlace = (): Place => {
          if (anchorId) return { near: anchorId, side: anchorSide }
          return 'free'
        }

        if (title) {
          const res = await currentBoard.agent.runner.run({
            actions: [{ op: 'write', text: title, at: nextPlace(), style: 'typed' }],
          })
          const first = res.ok ? res.value[0] : undefined
          if (first && 'ok' in first && first.ok && first.id) {
            if (nearId) placeShapeNear(currentBoard, first.id, nearId, side, 28, true)
            createdIds.push(first.id)
            anchorId = first.id
            anchorSide = 'below'
            tightStack = true
          }
        }

        const segments = splitBoardContentSegments(content, format)
        for (const segment of segments) {
          if (segment.kind === 'latex') {
            let inserted = false
            try {
              const camera = currentBoard.core.camera
              const fallbackAt = camera ? { x: camera.x, y: camera.y } : { x: 200, y: 200 }
              const added = await insertLatexImage(currentBoard, segment.latex, fallbackAt)
              if (added) {
                if (anchorId) {
                  placeShapeNear(currentBoard, added.id, anchorId, anchorSide, tightStack ? 10 : 28, tightStack)
                }
                createdIds.push(added.id)
                anchorId = added.id
                anchorSide = 'below'
                tightStack = true
                inserted = true
              }
            } catch {
              // fall through to clean Unicode math
            }
            if (!inserted) {
              const res = await currentBoard.agent.runner.run({
                actions: [
                  {
                    op: 'write',
                    text: latexToReadableUnicode(segment.latex).slice(0, 3900),
                    at: nextPlace(),
                    style: 'typed',
                  },
                ],
              })
              const first = res.ok ? res.value[0] : undefined
              if (first && 'ok' in first && first.ok && first.id) {
                if (anchorId) placeShapeNear(currentBoard, first.id, anchorId, anchorSide, tightStack ? 10 : 28, tightStack)
                createdIds.push(first.id)
                anchorId = first.id
                anchorSide = 'below'
                tightStack = true
              }
            }
          } else {
            const res = await currentBoard.agent.runner.run({
              actions: [
                {
                  op: 'write',
                  text: segment.text.slice(0, 3900),
                  at: nextPlace(),
                  style: 'typed',
                },
              ],
            })
            const first = res.ok ? res.value[0] : undefined
            if (first && 'ok' in first && first.ok && first.id) {
              if (anchorId) placeShapeNear(currentBoard, first.id, anchorId, anchorSide, tightStack ? 10 : 28, tightStack)
              createdIds.push(first.id)
              anchorId = first.id
              anchorSide = 'below'
              tightStack = true
            }
          }
        }

        // Keep heading + formula/explanation grouped together as one movable unit
        if (createdIds.length >= 2) {
          groupShapes(currentBoard.core, createdIds)
        }
        currentBoard.view?.requestFrame()
        return { written: true, ids: createdIds }
      }

      if (call.name === 'move_item') {
        const itemId = typeof args.itemId === 'string' ? args.itemId.trim() : ''
        if (!itemId) return { moved: false, error: 'Missing itemId' }
        // If the item belongs to a group, move the whole group so heading + formula stay together
        const rec = currentBoard.core.store.get(itemId) as ShapeRecord | undefined
        const moveTargetId =
          rec?.parent && (currentBoard.core.store.get(rec.parent) as ShapeRecord | undefined)?.kind === 'group'
            ? rec.parent
            : itemId
        const nearId = typeof args.nearId === 'string' && args.nearId.trim() ? args.nearId.trim() : null
        if (nearId) {
          const moved = placeShapeNear(currentBoard, moveTargetId, nearId, parseSide(args.side), 28, false)
          return { moved, itemId: moveTargetId, nearId, side: parseSide(args.side) }
        }
        const dx = typeof args.dx === 'number' && Number.isFinite(args.dx) ? args.dx : 0
        const dy = typeof args.dy === 'number' && Number.isFinite(args.dy) ? args.dy : 0
        const res = translateShapes(currentBoard.core, [moveTargetId], dx, dy)
        currentBoard.view?.requestFrame()
        return { moved: res.ok, itemId: moveTargetId, dx, dy }
      }

      if (call.name === 'edit_item') {
        const itemId = typeof args.itemId === 'string' ? args.itemId.trim() : ''
        const content = typeof args.content === 'string' ? args.content.trim() : ''
        if (!itemId || !content) return { edited: false, error: 'Missing itemId or content' }
        const rec = currentBoard.core.store.get(itemId) as ShapeRecord | undefined
        const isLatex = args.format === 'latex' || getLatexMeta(rec) !== null
        if (isLatex) {
          const updated = await replaceLatexImageInPlace(currentBoard, itemId, content)
          return updated ? { edited: true, id: updated.id } : { edited: false }
        }
        const res = await currentBoard.agent.runner.run({
          actions: [{ op: 'edit', id: itemId, text: content.slice(0, 3900) }],
        })
        currentBoard.view?.requestFrame()
        return { edited: res.ok, id: itemId }
      }

      if (call.name === 'delete_item') {
        const itemId = typeof args.itemId === 'string' ? args.itemId.trim() : ''
        if (!itemId) return { deleted: false, error: 'Missing itemId' }
        const res = deleteShapes(currentBoard.core, [itemId])
        currentBoard.view?.requestFrame()
        return { deleted: res.ok, id: itemId }
      }

      if (call.name === 'board_action') {
        const action = typeof args.action === 'string' ? args.action : ''
        const itemIds = Array.isArray(args.itemIds)
          ? args.itemIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          : [...currentBoard.core.selection.ids]
        const core = currentBoard.core

        if (action === 'select_tool') {
          const tool = typeof args.tool === 'string' ? args.tool.trim() : ''
          if (!tool) return { ok: false, error: 'Missing tool' }
          const res = currentBoard.setTool(tool)
          return { ok: res.ok, tool }
        }
        if (action === 'lasso_select') {
          const reg = args.region as { x?: number; y?: number; w?: number; h?: number } | undefined
          if (!reg || typeof reg.x !== 'number' || typeof reg.y !== 'number' || typeof reg.w !== 'number' || typeof reg.h !== 'number') {
            return { ok: false, error: 'Missing region { x, y, w, h }' }
          }
          const picked = pickInBox(core, {
            minX: reg.x,
            minY: reg.y,
            maxX: reg.x + Math.abs(reg.w),
            maxY: reg.y + Math.abs(reg.h),
          })
          const pickedIds = picked.map((s) => s.id)
          core.selection.set(pickedIds)
          currentBoard.view?.requestFrame()
          return { ok: true, selectedIds: pickedIds }
        }
        if (action === 'undo') {
          const done = core.history.undo()
          currentBoard.view?.requestFrame()
          return { ok: done }
        }
        if (action === 'redo') {
          const done = core.history.redo()
          currentBoard.view?.requestFrame()
          return { ok: done }
        }
        if (action === 'zoom_fit') {
          const fit = currentBoard.host.key({ key: '1', shift: true, mod: false, alt: false, down: true, repeat: false })
          currentBoard.view?.requestFrame()
          return { ok: fit }
        }
        if (action === 'zoom') {
          const camera = core.camera
          if (!camera) return { ok: false, error: 'No active camera' }
          const targetZoom =
            typeof args.zoomLevel === 'number' && Number.isFinite(args.zoomLevel)
              ? Math.max(0.2, Math.min(4, args.zoomLevel))
              : camera.zoom * 0.75
          const vw = currentBoard.element?.clientWidth || 1200
          const vh = currentBoard.element?.clientHeight || 800
          camera.zoomAbout(targetZoom, vw / 2, vh / 2, performance.now())
          currentBoard.view?.requestFrame()
          return { ok: true, zoom: camera.zoom }
        }
        if (action === 'pan') {
          const camera = core.camera
          if (!camera) return { ok: false, error: 'No active camera' }
          const dx = typeof args.dx === 'number' && Number.isFinite(args.dx) ? args.dx : 0
          const dy = typeof args.dy === 'number' && Number.isFinite(args.dy) ? args.dy : 0
          camera.panBy(dx, dy)
          currentBoard.view?.requestFrame()
          return { ok: true, x: camera.x, y: camera.y }
        }
        if (action === 'focus_item') {
          const camera = core.camera
          const targetId = itemIds[0]
          if (!camera || !targetId) return { ok: false, error: 'Missing camera or itemId' }
          const box = getShapeBox(currentBoard, targetId)
          if (!box) return { ok: false, error: 'Item not found' }
          const vw = currentBoard.element?.clientWidth || 1200
          const vh = currentBoard.element?.clientHeight || 800
          const zoom = Math.max(0.35, Math.min(1.6, Math.min((vw * 0.65) / box.w, (vh * 0.65) / box.h)))
          const centerX = box.x + box.w / 2
          const centerY = box.y + box.h / 2
          const nextX = centerX - vw / (2 * zoom)
          const nextY = centerY - vh / (2 * zoom)
          camera.moveTo(nextX, nextY, zoom, performance.now())
          currentBoard.view?.requestFrame()
          return { ok: true, focused: targetId, zoom }
        }
        if (itemIds.length === 0) return { ok: false, error: 'No target items' }

        if (action === 'style') {
          const patch: Record<string, unknown> = {}
          if (typeof args.color === 'string') patch.color = args.color
          if (typeof args.fill === 'string') patch.fill = args.fill
          if (args.fillStyle === 'solid' || args.fillStyle === 'hatch' || args.fillStyle === 'crosshatch') patch.fillStyle = args.fillStyle
          if (typeof args.size === 'number' && Number.isFinite(args.size)) patch.size = args.size
          if (typeof args.opacity === 'number' && Number.isFinite(args.opacity)) patch.opacity = Math.max(0, Math.min(1, args.opacity))
          if (args.dash === 'solid' || args.dash === 'dashed' || args.dash === 'dotted') patch.dash = args.dash
          if (args.font === 'sans' || args.font === 'serif' || args.font === 'mono' || args.font === 'hand') patch.font = args.font
          const res = styleShapes(core, itemIds, patch as Parameters<typeof styleShapes>[2])
          currentBoard.view?.requestFrame()
          return { ok: res.ok, styled: itemIds }
        }
        if (action === 'lock' || action === 'unlock') {
          const res = setLocked(core, itemIds, action === 'lock')
          currentBoard.view?.requestFrame()
          return { ok: res.ok, locked: action === 'lock', itemIds }
        }
        if (action === 'duplicate') {
          const copied = copySelection(core, itemIds)
          if (!copied.ok) return { ok: false }
          const pasted = pasteData(core, copied.value, undefined)
          if (pasted.ok) core.selection.set(pasted.value)
          currentBoard.view?.requestFrame()
          return { ok: pasted.ok, ids: pasted.ok ? pasted.value : [] }
        }
        if (action === 'group') {
          const res = groupShapes(core, itemIds)
          if (res.ok) core.selection.set(res.value)
          currentBoard.view?.requestFrame()
          return { ok: res.ok }
        }
        if (action === 'ungroup') {
          const res = ungroupShapes(core, itemIds)
          if (res.ok) core.selection.set(res.value)
          currentBoard.view?.requestFrame()
          return { ok: res.ok }
        }
        if (action === 'flip_h' || action === 'flip_v') {
          const res = flipShapes(core, itemIds, action === 'flip_h' ? 'x' : 'y')
          currentBoard.view?.requestFrame()
          return { ok: res.ok }
        }
        if (action === 'bring_front' || action === 'send_back') {
          const res = orderShapes(core, itemIds, action === 'bring_front' ? 'front' : 'back')
          currentBoard.view?.requestFrame()
          return { ok: res.ok }
        }
        if (action === 'align') {
          const how = (args.align ?? 'left') as AlignHow
          const res = alignShapes(core, itemIds, how)
          currentBoard.view?.requestFrame()
          return { ok: res.ok, align: how }
        }
        if (action === 'distribute') {
          const axis = args.axis === 'y' ? 'y' : 'x'
          const res = distributeShapes(core, itemIds, axis)
          currentBoard.view?.requestFrame()
          return { ok: res.ok, axis }
        }
        return { ok: false, error: `Unknown board_action "${action}"` }
      }

      if (call.name === 'control_figure') {
        const figureId = typeof args.figureId === 'string' ? args.figureId.trim() : ''
        const action = typeof args.action === 'string' ? args.action : 'play'
        if (!figureId) return { controlled: false, error: 'Missing figureId' }
        const rec = currentBoard.core.store.get(figureId) as
          | { id: string; kind?: string; props?: { script?: string } }
          | undefined
        if (!rec || rec.kind !== 'figure') return { controlled: false, error: 'Figure not found' }

        // Select and activate the figure so sliders and live canvas are visible to the learner
        currentBoard.core.selection.set([figureId])
        currentBoard.view?.figures.activate(figureId)

        if (action === 'camera') {
          const view = (
            args.cameraView === 'top' ||
            args.cameraView === 'front' ||
            args.cameraView === 'side' ||
            args.cameraView === 'back'
              ? args.cameraView
              : 'iso'
          ) as Camera3DViewId
          const script = rec.props?.script ?? ''
          if (!script) return { controlled: false, error: 'Figure has no script' }
          const nextScript = apply3DCameraToScript(script, view)
          patchShapes(currentBoard.core, new Map([[figureId, { props: { script: nextScript } }]]))
          currentBoard.view?.requestFrame()
          return { controlled: true, figureId, cameraView: view }
        }

        if (action === 'play' || action === 'pause') {
          if (userSnapTimerRef.current !== null) {
        window.clearTimeout(userSnapTimerRef.current)
        userSnapTimerRef.current = null
      }
      if (sliderAnimRafRef.current) {
            cancelAnimationFrame(sliderAnimRafRef.current)
            sliderAnimRafRef.current = 0
          }
          const btnSelector =
            action === 'play'
              ? 'button[aria-label*="Play" i], button[title*="Play" i]'
              : 'button[aria-label*="Pause" i], button[title*="Pause" i]'
          const btn = currentBoard.element?.querySelector<HTMLButtonElement>(btnSelector)
          if (btn) btn.click()
          currentBoard.view?.requestFrame()
          return { controlled: true, figureId, action }
        }

        if (action === 'animate_slider') {
          const sliderName = typeof args.sliderName === 'string' ? args.sliderName.trim() : ''
          const toValue = typeof args.toValue === 'number' && Number.isFinite(args.toValue) ? args.toValue : null
          const durationMs =
            typeof args.durationMs === 'number' && Number.isFinite(args.durationMs)
              ? Math.max(400, Math.min(4000, args.durationMs))
              : 1500
          const script = rec.props?.script ?? ''
          if (!sliderName || toValue === null || !script) {
            return { controlled: false, error: 'Missing sliderName or toValue' }
          }
          const escaped = sliderName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          const lineRe = new RegExp(`^(\\s*${escaped}\\s*=\\s*)(-?\\d+(?:\\.\\d+)?)(.*)$`)
          const currentMatch = script.split('\n').map((l) => lineRe.exec(l)).find(Boolean)
          if (!currentMatch) {
            return { controlled: false, error: `Slider "${sliderName}" not found on figure` }
          }
          const fromValue = Number(currentMatch[2])
          if (sliderAnimRafRef.current) cancelAnimationFrame(sliderAnimRafRef.current)

          const startTs = performance.now()
          let lastWrite = 0
          const step = (now: number) => {
            const t = Math.min(1, (now - startTs) / durationMs)
            const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
            if (t === 1 || now - lastWrite >= 40) {
              lastWrite = now
              const val = Number((fromValue + (toValue - fromValue) * eased).toFixed(3))
              const latest = (currentBoard.core.store.get(figureId) as { props?: { script?: string } } | undefined)?.props?.script ?? script
              const nextScript = latest
                .split('\n')
                .map((line) => (lineRe.test(line) ? line.replace(lineRe, `$1${val}$3`) : line))
                .join('\n')
              patchShapes(
                currentBoard.core,
                new Map([[figureId, { props: { script: nextScript } }]]),
                { mergeKey: `tutor-slider-${figureId}-${sliderName}` },
              )
              currentBoard.view?.requestFrame()
            }
            if (t < 1) {
              sliderAnimRafRef.current = requestAnimationFrame(step)
            } else {
              sliderAnimRafRef.current = 0
            }
          }
          sliderAnimRafRef.current = requestAnimationFrame(step)
          return { controlled: true, figureId, sliderName, fromValue, toValue, durationMs }
        }

        return { controlled: false }
      }

      if (call.name === 'draw_diagram') {
        const rawNodes = Array.isArray(args.nodes) ? args.nodes : []
        const rawEdges = Array.isArray(args.edges) ? args.edges : []
        const direction = args.direction === 'vertical' ? 'vertical' : 'horizontal'
        const stepSide: Side = direction === 'vertical' ? 'below' : 'right'
        const firstPlace = resolvePlace(args.nearId, args.side)
        const nearId = typeof args.nearId === 'string' && args.nearId.trim() ? args.nearId.trim() : null
        const side = parseSide(args.side)

        const keyToId = new Map<string, string>()
        const createdIds: string[] = []
        let prevId: string | null = null

        for (const rawNode of rawNodes.slice(0, 10)) {
          const node = rawNode as { key?: string; label?: string; kind?: string }
          const key = typeof node.key === 'string' && node.key.trim() ? node.key.trim() : `n${createdIds.length}`
          const label = typeof node.label === 'string' ? node.label.trim().slice(0, 140) : ''
          if (!label) continue
          const kind =
            node.kind === 'ellipse' || node.kind === 'diamond' || node.kind === 'sticky'
              ? node.kind
              : 'rect'
          const boxW = Math.max(190, Math.min(280, label.length * 9 + 48))
          const boxH = 76
          const at: Place = prevId ? { near: prevId, side: stepSide } : firstPlace
          const res = await currentBoard.agent.runner.run({
            actions: [{ op: 'shape', kind, label, at, w: boxW, h: boxH }],
          })
          const first = res.ok ? res.value[0] : undefined
          if (first && 'ok' in first && first.ok && first.id) {
            if (prevId) {
              // Generous spacing between diagram nodes so arrow labels never collide with box borders
              placeShapeNear(
                currentBoard,
                first.id,
                prevId,
                stepSide,
                stepSide === 'right' ? 132 : 104,
                false,
                false,
              )
            } else if (nearId) {
              placeShapeNear(currentBoard, first.id, nearId, side, 40, false, true)
            }
            keyToId.set(key, first.id)
            createdIds.push(first.id)
            prevId = first.id
          }
        }

        for (const rawEdge of rawEdges.slice(0, 14)) {
          const edge = rawEdge as { from?: string; to?: string; label?: string }
          const fromId = typeof edge.from === 'string' ? keyToId.get(edge.from.trim()) : undefined
          const toId = typeof edge.to === 'string' ? keyToId.get(edge.to.trim()) : undefined
          if (!fromId || !toId) continue
          const res = await currentBoard.agent.runner.run({
            actions: [
              {
                op: 'arrow',
                from: fromId,
                to: toId,
                ...(typeof edge.label === 'string' && edge.label.trim()
                  ? { label: edge.label.trim().slice(0, 60) }
                  : {}),
              },
            ],
          })
          const first = res.ok ? res.value[0] : undefined
          if (first && 'ok' in first && first.ok && first.id) {
            createdIds.push(first.id)
          }
        }

        // Auto-group all created boxes and arrows so the diagram stays intact when moved
        if (createdIds.length >= 2) {
          groupShapes(currentBoard.core, createdIds)
        }
        currentBoard.view?.requestFrame()
        return { drawn: true, count: createdIds.length, grouped: createdIds.length >= 2 }
      }

      if (call.name === 'highlight_region') {
        const read = currentBoard.agent.runner.read()
        const targetId =
          typeof args.targetId === 'string' && args.targetId.trim()
            ? args.targetId.trim()
            : read.ok
              ? read.value.items[read.value.items.length - 1]?.id
              : undefined
        if (!targetId) return { highlighted: false }
        const how = args.style === 'underline' ? 'underline' : 'circle'
        await currentBoard.agent.runner.run({
          actions: [{ op: 'mark', target: targetId, how }],
        })
        return { highlighted: true, targetId }
      }

      return null
    },
    [placeShapeNear],
  )

  const handleToolCalls = useCallback(
    async (calls: GeminiToolCall[]) => {
      const sessionId = sessionIdRef.current
      const ws = wsRef.current
      if (!sessionId || !ws || ws.readyState !== WebSocket.OPEN) return

      // Pause outgoing realtimeInput audio/video chunks while a toolCall is
      // awaiting its toolResponse — Gemini Live native-audio rejects audio
      // frames arriving mid-tool-call with WebSocket 1007 CONTENT_TYPE_AUDIO.
      toolCallInFlightRef.current += 1
      agentMutatingRef.current = true
      const functionResponses: Array<{
        id: string
        name: string
        response: Record<string, unknown>
        scheduling?: 'WHEN_IDLE' | 'INTERRUPT' | 'SILENT'
      }> = []

      try {
      for (const call of calls) {
        // 1. Local board tools run in-browser (< 10ms) with zero backend hop
        if (
          call.name === 'read_board' ||
          call.name === 'write_to_board' ||
          call.name === 'move_item' ||
          call.name === 'edit_item' ||
          call.name === 'delete_item' ||
          call.name === 'board_action' ||
          call.name === 'control_figure' ||
          call.name === 'draw_diagram' ||
          call.name === 'highlight_region'
        ) {
          if (call.name !== 'read_board') {
            setPhase('thinking')
            setActivityLabel(
              call.name === 'draw_diagram'
                ? 'Drawing diagram…'
                : call.name === 'control_figure'
                  ? 'Animating graph…'
                  : call.name === 'board_action'
                    ? 'Updating board…'
                    : call.name === 'move_item'
                      ? 'Moving on board…'
                      : call.name === 'edit_item'
                        ? 'Updating formula…'
                        : call.name === 'delete_item'
                          ? 'Removing item…'
                          : 'Writing on board…',
            )
          }
          try {
            const response = (await runLocalBoardTool(call)) ?? { ok: true }
            functionResponses.push({ id: call.id, name: call.name, response, scheduling: 'WHEN_IDLE' })
          } catch (cause) {
            functionResponses.push({
              id: call.id,
              name: call.name,
              response: { error: apiErrorMessage(cause) },
              scheduling: 'WHEN_IDLE',
            })
          }
          continue
        }

        // 2. Truly NON_BLOCKING 2D/3D figure generation: Nova keeps talking while the figure
        // renders in the background, and receives the real result WHEN_IDLE once it lands.
        if (call.name === 'insert_figure_2d_3d') {
          const args = call.args ?? {}
          const nearPlace = resolvePlace(args.nearId, args.side)
          setActivityLabel('Drawing 2D/3D figure…')

          void tutorApi
            .executeTool(sessionId, { name: call.name, args })
            .then(async (result) => {
              const currentBoard = boardRef.current
              const action = result.clientAction as
                | { type?: string; figure?: { mode?: string; script?: string; height?: number } }
                | undefined
              let inserted = false
              if (currentBoard && action?.type === 'insert_figure') {
                const lines = (action.figure?.script ?? '')
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean)
                if (lines.length > 0) {
                  await currentBoard.agent.runner.run({
                    actions: [
                      {
                        op: 'figure',
                        mode: action.figure?.mode || 'figure',
                        lines,
                        at: nearPlace,
                        w: 460,
                        h: Math.max(280, Math.min(520, action.figure?.height ?? 320)),
                      },
                    ],
                  })
                  inserted = true
                }
              }
              if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    toolResponse: {
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: { inserted },
                          scheduling: 'WHEN_IDLE',
                        },
                      ],
                    },
                  }),
                )
              }
            })
            .catch((cause) => {
              if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    toolResponse: {
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: { inserted: false, error: apiErrorMessage(cause) },
                          scheduling: 'WHEN_IDLE',
                        },
                      ],
                    },
                  }),
                )
              }
            })
            .finally(() => {
              setActivityLabel((current) =>
                current === 'Drawing 2D/3D figure…' ? null : current,
              )
            })
          continue
        }

        // 3. Backend-grounded tools (workspace search + voice-to-note Accept/Decline proposals)
        setPhase('thinking')
        setActivityLabel(
          call.name === 'propose_note_addition'
            ? 'Adding suggestion to your note…'
            : 'Checking your notes…',
        )
        try {
          const result = await tutorApi.executeTool(sessionId, {
            name: call.name,
            args: call.args ?? {},
          })
          const action = result.clientAction as { type?: string } | undefined
          if (action?.type === 'refresh_note_proposals') {
            void queryClient.invalidateQueries({ queryKey: ['note-proposals'] })
          }
          functionResponses.push({
            id: call.id,
            name: call.name,
            response: result.modelResponse,
            scheduling: 'WHEN_IDLE',
          })
        } catch (cause) {
          functionResponses.push({
            id: call.id,
            name: call.name,
            response: { error: apiErrorMessage(cause) },
            scheduling: 'WHEN_IDLE',
          })
        }
      }

      setActivityLabel((current) =>
        current === 'Drawing 2D/3D figure…' ? current : null,
      )
      if (functionResponses.length > 0 && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ toolResponse: { functionResponses } }))
      }
      setPhase((current) => (current === 'thinking' ? 'listening' : current))
      } finally {
        toolCallInFlightRef.current = Math.max(0, toolCallInFlightRef.current - 1)
        window.setTimeout(() => {
          agentMutatingRef.current = false
        }, 120)
      }
    },
    [runLocalBoardTool],
  )

  const stop = useCallback(
    async (
      reason = 'user_ended',
      providerError?: { code?: number; message?: string },
    ) => {
      const ws = wsRef.current
      wsRef.current = null
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        try {
          ws.close()
        } catch {
          // ignore
        }
      }

      micStreamRef.current?.getTracks().forEach((track) => track.stop())
      micStreamRef.current = null

      if (inputCtxRef.current) {
        void inputCtxRef.current.close().catch(() => {})
        inputCtxRef.current = null
      }
      clearPlayback()
      analyserRef.current = null
      if (outputCtxRef.current) {
        void outputCtxRef.current.close().catch(() => {})
        outputCtxRef.current = null
      }

      const sessionId = sessionIdRef.current
      sessionIdRef.current = null
      const audioMs =
        setupCompletedRef.current && startedAtRef.current
          ? Math.max(0, Date.now() - startedAtRef.current)
          : 0
      if (userSnapTimerRef.current !== null) {
        window.clearTimeout(userSnapTimerRef.current)
        userSnapTimerRef.current = null
      }
      if (sliderAnimRafRef.current) {
        cancelAnimationFrame(sliderAnimRafRef.current)
        sliderAnimRafRef.current = 0
      }
      startedAtRef.current = 0
      setupCompletedRef.current = false
      toolCallInFlightRef.current = 0
      lastSnapshotHashRef.current = null
      setActivityLabel(null)
      setPhase('idle')

      if (sessionId) {
        const stats = statsRef.current
        await tutorApi
          .endSession(sessionId, {
            audioMs,
            snapshotCount: stats.snapshotCount,
            inputTokens: stats.inputTokens,
            outputTokens: stats.outputTokens,
            imageTokens: stats.imageTokens,
            reason,
            ...(providerError?.code !== undefined
              ? { providerErrorCode: providerError.code }
              : {}),
            ...(providerError?.message
              ? { providerErrorMessage: providerError.message.slice(0, 500) }
              : {}),
          })
          .catch(() => {})
      }
    },
    [clearPlayback],
  )

  const start = useCallback(
    async (options: StartOptions) => {
      if (phase !== 'idle') return
      setError(null)
      setPhase('connecting')
      statsRef.current = { snapshotCount: 0, inputTokens: 0, outputTokens: 0, imageTokens: 0 }
      lastSnapshotHashRef.current = null

      try {
        // Request mic & mint ephemeral token in parallel to shave startup time
        const [stream, started] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          }),
          tutorApi.startSession({
            personalityId: options.personalityId,
            voiceName: options.voiceName,
            surface: options.surface,
            boardId: options.boardId,
            spaceId: options.spaceId ?? undefined,
          }),
        ])
        micStreamRef.current = stream
        sessionIdRef.current = started.session.id
        startedAtRef.current = Date.now()

        const outputCtx = new AudioContext({ sampleRate: 24000 })
        outputCtxRef.current = outputCtx
        const analyser = outputCtx.createAnalyser()
        analyser.fftSize = 256
        analyser.connect(outputCtx.destination)
        analyserRef.current = analyser
        nextPlayTimeRef.current = outputCtx.currentTime

        const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${started.live.apiVersion}.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(started.live.token)}`
        const ws = new WebSocket(wsUrl)
        wsRef.current = ws

        ws.onopen = () => {
          const modelName = started.live.model.startsWith('models/')
            ? started.live.model
            : `models/${started.live.model}`
          ws.send(JSON.stringify({ setup: { model: modelName } }))
        }

        ws.onmessage = async (event) => {
          const raw = typeof event.data === 'string' ? event.data : await (event.data as Blob).text()
          let msg: Record<string, unknown>
          try {
            msg = JSON.parse(raw) as Record<string, unknown>
          } catch {
            return
          }

          if (msg.setupComplete) {
            setupCompletedRef.current = true
            startedAtRef.current = Date.now()
            setPhase('listening')
            sendBoardSnapshot(true)

            // Low-latency 20ms mic capture via AudioWorklet (falls back to 1024-sample ScriptProcessor)
            const inputCtx = new AudioContext()
            inputCtxRef.current = inputCtx
            const source = inputCtx.createMediaStreamSource(stream)
            const sendChunk = (samples: Float32Array) => {
              if (
                mutedRef.current ||
                toolCallInFlightRef.current > 0 ||
                ws.readyState !== WebSocket.OPEN
              ) {
                return
              }
              const pcmBase64 = float32ToPcm16Base64(samples, inputCtx.sampleRate, 16000)
              ws.send(
                JSON.stringify({
                  realtimeInput: {
                    audio: { mimeType: 'audio/pcm;rate=16000', data: pcmBase64 },
                  },
                }),
              )
            }

            if (inputCtx.audioWorklet) {
              try {
                const blobUrl = URL.createObjectURL(
                  new Blob([MIC_WORKLET_SOURCE], { type: 'application/javascript' }),
                )
                await inputCtx.audioWorklet.addModule(blobUrl)
                URL.revokeObjectURL(blobUrl)
                const workletNode = new AudioWorkletNode(inputCtx, 'tutor-mic-processor')
                workletNode.port.onmessage = (e: MessageEvent<Float32Array>) => sendChunk(e.data)
                source.connect(workletNode)
                return
              } catch {
                // Fall back to low-latency ScriptProcessor below
              }
            }

            const processor = inputCtx.createScriptProcessor(1024, 1, 1)
            processor.onaudioprocess = (audioEvent) => {
              sendChunk(audioEvent.inputBuffer.getChannelData(0))
            }
            source.connect(processor)
            processor.connect(inputCtx.destination)
            return
          }

          const resumption = msg.sessionResumptionUpdate as
            | { newHandle?: string; resumable?: boolean }
            | undefined
          if (resumption?.resumable && typeof resumption.newHandle === 'string' && resumption.newHandle) {
            resumptionHandleRef.current = resumption.newHandle
          }

          const usage = msg.usageMetadata as
            | { promptTokenCount?: number; responseTokenCount?: number }
            | undefined
          if (usage) {
            if (typeof usage.promptTokenCount === 'number') {
              statsRef.current.inputTokens = Math.max(statsRef.current.inputTokens, usage.promptTokenCount)
            }
            if (typeof usage.responseTokenCount === 'number') {
              statsRef.current.outputTokens = Math.max(statsRef.current.outputTokens, usage.responseTokenCount)
            }
          }

          const serverContent = msg.serverContent as
            | {
                interrupted?: boolean
                modelTurn?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> }
              }
            | undefined
          if (serverContent?.interrupted) {
            clearPlayback()
            setPhase('listening')
          }
          const parts = serverContent?.modelTurn?.parts ?? []
          for (const part of parts) {
            if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) {
              playPcm24k(part.inlineData.data)
            }
          }

          const toolCall = msg.toolCall as { functionCalls?: GeminiToolCall[] } | undefined
          if (toolCall?.functionCalls?.length) {
            void handleToolCalls(toolCall.functionCalls)
          }
        }

        ws.onerror = () => {
          setError('Live tutor is temporarily unavailable. Please try again in a moment.')
        }

        ws.onclose = (event) => {
          if (wsRef.current === ws) {
            if (event.code !== 1000) {
              const reasonText = event.reason?.trim() || ''
              const expired = /token has expired/i.test(reasonText)
              setError(
                expired
                  ? 'Your live tutor session time limit was reached.'
                  : 'Live tutor is temporarily unavailable. Please try again in a moment.',
              )
              void stop(expired ? 'quota_expired' : `ws_close_${event.code}`, {
                code: event.code,
                message: reasonText || undefined,
              })
              return
            }
            void stop('connection_closed')
          }
        }
      } catch (cause) {
        setError(
          cause instanceof DOMException && cause.name === 'NotAllowedError'
            ? 'Microphone permission is required to talk to your AI tutor.'
            : apiErrorMessage(cause),
        )
        await stop('start_failed')
      }
    },
    [phase, sendBoardSnapshot, clearPlayback, playPcm24k, handleToolCalls, stop],
  )

  const toggleMute = useCallback(() => {
    setMuted((current) => {
      const next = !current
      mutedRef.current = next
      return next
    })
  }, [])

  // Auto-send a single deduplicated snapshot 2.5s after the USER finishes drawing/editing
  // (never after agent mutations, so we never spend video tokens showing the agent its own edits).
  useEffect(() => {
    if (!board || phase === 'idle' || phase === 'connecting') return
    const stopStore = board.core.store.on((diff) => {
      if (!diff.history || diff.origin !== 'user' || agentMutatingRef.current) return
      if (userSnapTimerRef.current !== null) window.clearTimeout(userSnapTimerRef.current)
      userSnapTimerRef.current = window.setTimeout(() => {
        userSnapTimerRef.current = null
        sendBoardSnapshot(false)
      }, 2500)
    })
    return () => {
      stopStore()
      if (userSnapTimerRef.current !== null) {
        window.clearTimeout(userSnapTimerRef.current)
        userSnapTimerRef.current = null
      }
    }
  }, [board, phase, sendBoardSnapshot])

  useEffect(() => {
    return () => {
      void stop('unmounted')
    }
  }, [stop])

  return {
    phase,
    isLive: phase !== 'idle',
    muted,
    error,
    activityLabel,
    start,
    stop,
    toggleMute,
    sendBoardSnapshot,
  }
}
