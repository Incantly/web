'use client'

import { useMemo } from 'react'
import katex from 'katex'
import { splitLiveText, splitMathText } from './liveTextModel'

function InlineMath({ tex, display }: { tex: string; display: boolean }) {
  const html = useMemo(
    () => katex.renderToString(tex, { throwOnError: false, displayMode: display, output: 'htmlAndMathml' }),
    [tex, display],
  )
  if (display) {
    // eslint-disable-next-line incantly/no-raw-html-injection -- KaTeX renderToString output with trust: false
    return <span className="my-2 block overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} />
  }
  // eslint-disable-next-line incantly/no-raw-html-injection -- KaTeX renderToString output with trust: false
  return <span className="inline-block align-baseline" dangerouslySetInnerHTML={{ __html: html }} />
}

function MathSegment({ text }: { text: string }) {
  const segments = useMemo(() => splitMathText(text), [text])
  if (segments.length === 1 && segments[0].kind === 'text') return <>{text}</>
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === 'text' ? (
          <span key={index}>{segment.text}</span>
        ) : (
          <InlineMath key={index} tex={segment.tex} display={segment.display} />
        ),
      )}
    </>
  )
}

/**
 * Text that may hold a note's live values (`{{r2}}`) and/or LaTeX math (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`).
 * Live values render as named pills; math expressions are typeset with KaTeX.
 */
export function LiveText({ text }: { text: string }) {
  const parts = splitLiveText(text)
  if (parts.length === 1 && parts[0].kind === 'text') return <MathSegment text={text} />
  return (
    <>
      {parts.map((part, index) =>
        part.kind === 'text' ? (
          <MathSegment key={index} text={part.text} />
        ) : (
          <span
            key={index}
            title="A live value from the note’s figure. Open the note to see it change."
            className="mx-0.5 inline-flex items-baseline rounded-lg border border-default bg-surface px-1.5 align-baseline font-sans text-[0.8em] font-semibold text-muted"
          >
            <span className="sr-only">live value </span>
            {part.name}
          </span>
        ),
      )}
    </>
  )
}
