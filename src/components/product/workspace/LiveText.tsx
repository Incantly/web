import { splitLiveText } from './liveTextModel'

/**
 * Text that may hold a note's live values (`{{r2}}`). Each one shows as a small
 * pill with its name, since the figure that fills it in lives in the note.
 */
export function LiveText({ text }: { text: string }) {
  const parts = splitLiveText(text)
  if (parts.length === 1 && parts[0].kind === 'text') return <>{text}</>
  return <>{parts.map((part, index) => part.kind === 'text'
    ? <span key={index}>{part.text}</span>
    : <span key={index} title="A live value from the note’s figure. Open the note to see it change."
      className="mx-0.5 inline-flex items-baseline rounded-lg border border-default bg-surface px-1.5 align-baseline font-sans text-[0.8em] font-semibold text-muted">
      <span className="sr-only">live value </span>{part.name}
    </span>)}</>
}
