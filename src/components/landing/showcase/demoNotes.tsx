import type { ReactNode } from 'react'
import katex from 'katex'
import type { CurrentUser } from '../../product/SessionGate'
import type { NoteRecord, SourceRecord, SpaceRecord } from '../../product/workspace/model'
import type { VisualKind } from './VizBlock'

/** Sample workspace the landing showcase renders the real sidebar against. */

export const demoUser: CurrentUser = { id: 'demo', name: 'Ada Okafor', email: 'ada@example.com' }

const space = (id: string, name: string, icon: string): SpaceRecord => ({ id, name, icon, cover: null, description: null, homeNoteId: null, status: 'ACTIVE', retentionHold: false, updatedAt: 0 })
export const demoSpaces: SpaceRecord[] = [
  space('finance', 'Finance & wealth', '◈'),
  space('mind', 'Mind & memory', '✦'),
  space('science', 'Science & space', '☉'),
]

const note = (id: string, title: string, spaceId: string): NoteRecord => ({ id, title, spaceId, updatedAt: 0, currentRevisionId: null, shared: false })
export const demoNotes: NoteRecord[] = [
  note('compound', 'Why starting 10 years earlier changes everything', 'finance'),
  note('kepler', 'Why planets speed up near the Sun', 'science'),
  note('memory', 'Why spaced repetition beats cramming', 'mind'),
  note('market', 'How a demand surge moves market prices', 'finance'),
  note('wave3d', 'How two ripples interfere in 3D', 'science'),
  note('cities', 'Why do cities stay warm at night?', 'science'),
  note('habits', 'How tiny habits compound', 'mind'),
]

const source = (id: string, kind: SourceRecord['kind'], title: string): SourceRecord => ({ id, kind, title, status: 'READY', sensitivity: 'PRIVATE', updatedAt: 0, stage: null, failureCode: null, partialReason: null, assetId: null })
export const demoSources: SourceRecord[] = [
  source('money', 'FILE', 'Psychology of Money notes.pdf'),
  source('memory', 'YOUTUBE_TRANSCRIPT', 'Lecture: memory & spaced recall'),
]

const tex = (source: string, displayMode = false) => katex.renderToString(source, { throwOnError: false, displayMode })
const TeX = ({ source, display = false, demo }: { source: string; display?: boolean; demo?: string }) =>
  // KaTeX output is generated from the constant strings in this file, never from user input.
  display
    ? <div data-type="block-math" data-demo={demo} className="overflow-x-auto rounded-lg px-1 py-1 text-[0.72em] transition-colors sm:text-base" dangerouslySetInnerHTML={{ __html: tex(source, true) }} />
    : <span dangerouslySetInnerHTML={{ __html: tex(source) }} />

export type DemoNote = { kind: VisualKind; noteId: string; spaceId: string; title: string; tab: string; prompt: string; body: ReactNode }

export const demoScenes: DemoNote[] = [
  {
    kind: 'compound',
    noteId: 'compound',
    spaceId: 'finance',
    title: 'Why starting 10 years earlier changes everything',
    tab: 'Compound growth',
    prompt: 'Plot $1,000 invested today versus waiting 10 years, and highlight the gap.',
    body: <>
      <p>Investing $1,000 today instead of waiting a decade doesn’t just add ten extra years—it lets your returns earn their own returns. At an annual rate <TeX source="r" />, the balance (in $k) grows exponentially:</p>
      <TeX display demo="formula" source="A(t) = \$1\text{k} \cdot (1 + r)^t" />
      <p>Watch the <span className="font-medium text-emerald-600">green wealth gap</span> widen every year between the <span className="font-medium text-[#2563eb]">early investor</span> and someone who starts 10 years later, then adjust the annual return to see how fast it compounds.</p>
    </>,
  },
  {
    kind: 'kepler',
    noteId: 'kepler',
    spaceId: 'science',
    title: 'Why planets speed up near the Sun',
    tab: 'Kepler’s orbits',
    prompt: 'Simulate the orbit with live gravity & velocity vectors and the equal-area wedge.',
    body: <>
      <p>Kepler found that a planet moves on an ellipse with the Sun at one focus, sweeping out <strong>equal areas in equal times</strong> while gravity pulls with an inverse-square force:</p>
      <TeX display demo="formula" source="\frac{dA}{dt} = \frac{L}{2m} = \text{const}, \qquad \vec{F}_g = -\frac{GMm}{r^2}\,\hat{r}" />
      <p>Watch the <span className="font-medium text-emerald-600">green velocity vector</span> and <span className="font-medium text-red-500">red gravity pull</span> surge as the planet slingshots past the Sun, while the shaded blue wedge keeps its area constant.</p>
    </>,
  },
  {
    kind: 'memory',
    noteId: 'memory',
    spaceId: 'mind',
    title: 'Why spaced repetition beats cramming',
    tab: 'Memory curve',
    prompt: 'Compare cramming once versus spaced repetition over 90 days.',
    body: <>
      <p>Hermann Ebbinghaus showed that memory fades rapidly after a single cramming session. Revisiting an idea right before you forget increases its stability <TeX source="S" /> and flattens the forgetting curve:</p>
      <TeX display demo="formula" source="R(t) = 100\% \cdot e^{-t / S}" />
      <p>Compare <span className="font-medium text-red-500">cramming once</span> against <span className="font-medium text-[#2563eb]">spaced repetition</span>—and watch the <span className="font-medium text-emerald-600">green retention advantage</span> grow over 90 days.</p>
    </>,
  },
  {
    kind: 'market',
    noteId: 'market',
    spaceId: 'finance',
    title: 'How a demand surge moves market prices',
    tab: 'Supply & demand',
    prompt: 'Plot supply, shifting demand, equilibrium price, and consumer surplus.',
    body: <>
      <p>Markets settle where the amount sellers are willing to supply meets what buyers want to purchase. When demand shifts outward, both the clearing price <TeX source="P^*" /> and quantity <TeX source="Q^*" /> move along the supply curve:</p>
      <TeX display demo="formula" source="P_{\text{supply}}(Q) = P_{\text{demand}}(Q) \implies (Q^*, P^*)" />
      <p>Watch the <span className="font-medium text-emerald-600">green equilibrium point</span> and <span className="font-medium text-[#2563eb]">shaded consumer surplus</span> respond as demand rises and falls—or trigger a demand surge below.</p>
    </>,
  },
  {
    kind: 'wave3d',
    noteId: 'wave3d',
    spaceId: 'science',
    title: 'How two ripples interfere in 3D',
    tab: '3D wave sim',
    prompt: 'Simulate two wave sources interfering across a 3D surface.',
    body: <>
      <p>Drop two pebbles into a still pond and their ripples pass right through each other. Where two crests meet they double in height; where a crest meets a trough they cancel into calm nodal lines:</p>
      <TeX display demo="formula" source="z(x,y,t) = A\big[\sin(k r_1 - t) + \sin(k r_2 - t)\big] e^{-\alpha r^2}" />
      <p>Drag the 3D surface to orbit around the interference peaks, or change the wave frequency <TeX source="k" /> to watch the nodal lines tighten in real time.</p>
    </>,
  },
]
