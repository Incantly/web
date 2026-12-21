import { describe, expect, it } from 'vitest'
import { createDocument, createDocumentNodeId, type IncantlyDocument } from '@incantly/canvas-core/document'
import { incantlyDocumentToProseMirror, proseMirrorToIncantlyDocument } from './conversion'
import { memoryFigureHost } from './figureHost'

describe('FigureNode <-> incantlyFigure conversion conformance', () => {
  it('round-trips canonical FigureNode through ProseMirror with stable node ID and mapped metadata', () => {
    const base = createDocument({ title: 'Physics notes' })
    const figureNodeId = createDocumentNodeId()
    const doc: IncantlyDocument = {
      ...base,
      content: [
        ...base.content,
        {
          id: figureNodeId,
          type: 'figure',
          attrs: {
            figureId: 'fig_abc123',
            sdkVersion: '0.1.0',
            title: 'Harmonic Oscillator',
            caption: 'Damped spring motion',
            display: 'preview',
          },
        },
      ],
    }

    const toPm = incantlyDocumentToProseMirror(doc)
    expect(toPm.report.issues).toEqual([])
    const pmFigure = toPm.value.content?.[1]
    expect(pmFigure).toEqual({
      type: 'incantlyFigure',
      attrs: {
        id: figureNodeId,
        figureId: 'fig_abc123',
        sdkVersion: '0.1.0',
        concept: 'Harmonic Oscillator',
        description: 'Damped spring motion',
        display: 'preview',
      },
    })

    const roundTripped = proseMirrorToIncantlyDocument(toPm.value, { fallbackDocument: base })
    expect(roundTripped.report.issues).toEqual([])
    expect(roundTripped.value.content[1]).toEqual(doc.content[1])
  })

  it('omits and reports malformed incantlyFigure nodes missing figureId or sdkVersion', () => {
    const base = createDocument({ title: 'Bad figure' })
    const result = proseMirrorToIncantlyDocument(
      {
        type: 'doc',
        content: [
          { type: 'paragraph', attrs: { id: createDocumentNodeId() }, content: [{ type: 'text', text: 'Keep me' }] },
          { type: 'incantlyFigure', attrs: { id: createDocumentNodeId(), figureId: '', sdkVersion: '0.1.0' } },
        ],
      },
      { fallbackDocument: base },
    )

    expect(result.value.content).toHaveLength(1)
    expect(result.value.content[0]?.type).toBe('paragraph')
    expect(result.report.issues.some((issue) => issue.code === 'invalid_content')).toBe(true)
  })

  it('persists and updates Solutus scripts in memoryFigureHost', async () => {
    const host = memoryFigureHost()
    const created = await host.create({ mode: 'graphing', script: 'f(x) = sin(x)', title: 'Sine' })
    expect(created.id).toMatch(/^fig_local_/)

    const loaded = await host.load(created.id)
    expect(loaded.script).toBe('f(x) = sin(x)')

    const updated = await host.update(created.id, { script: 'f(x) = cos(x)', height: 420 })
    expect(updated.script).toBe('f(x) = cos(x)')
    expect(updated.height).toBe(420)
  })
})
