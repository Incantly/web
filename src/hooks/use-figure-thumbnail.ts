'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createHeadlessApp, exportFigure, type AppModeId } from '@incantly/sdk'
import { figureQueryKey } from '@/hooks/use-figures'
import type { DocumentFigureRecord } from '@/lib/document-editor/figureHost'
import { resolveFigureMode } from '@/components/product/workspace/figureModel'
import { figurePreviewScript } from '@/components/product/workspace/notePreviewModel'

/** A slider panel has no picture; the card leaves it out. */
export const CONTROLS = 'controls'
const THUMB_W = 480
const THUMB_H = 300
/** A moment a little into the film, so moving figures show a drawn trace rather than frame 0. */
const THUMB_T = 4

/** Draws a figure as an SVG data URL in a hidden SDK app: no DOM, no clock, no sliders. */
async function drawThumbnail(target: DocumentFigureRecord, all: readonly DocumentFigureRecord[]): Promise<string | null> {
  if (target.mode === 'controls') return CONTROLS
  const mode: AppModeId = resolveFigureMode(target.mode)
  const app = createHeadlessApp({ mode, readOnly: true, size: { width: THUMB_W, height: THUMB_H } })
  try {
    app.run(figurePreviewScript(target, all))
    const result = await exportFigure(app, { format: 'svg', width: THUMB_W, height: THUMB_H, t: THUMB_T })
    if (!('ok' in result) || !result.ok || !result.text) return null
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.text)}`
  } catch {
    return null
  } finally {
    ;(app as { destroy?: () => void }).destroy?.()
  }
}

/**
 * Pictures of a note's figures for its card, drawn locally from cached/inline figure records
 * without hitting `/v1/figures`.
 */
export function useFigureThumbnails(shownIds: readonly string[], allIds: readonly string[]) {
  const client = useQueryClient()
  const all = allIds
    .map((id) => client.getQueryData<DocumentFigureRecord>(figureQueryKey(id)))
    .filter((record): record is DocumentFigureRecord => Boolean(record && record.script))
  const version = all.map((record) => `${record.id}@${record.updatedAt}`).join('|')
  const thumbs = useQuery({
    queryKey: ['figure-thumbs', shownIds.join(','), version],
    enabled: all.length > 0 && shownIds.length > 0,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    queryFn: async () => {
      const out: Record<string, string | null> = {}
      for (const id of shownIds) {
        const target = all.find((record) => record.id === id)
        out[id] = target ? await drawThumbnail(target, all) : null
      }
      return out
    },
  })
  return { thumbs: thumbs.data ?? {}, loading: thumbs.isPending && all.length > 0 }
}
