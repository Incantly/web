import type { ReactNode, SVGProps } from 'react'

/** The board's tool and action icons: the same 24 by 24 outlines the board SDK draws, so both read as one set. */
const paths: Record<string, ReactNode> = {
  select: <path d="M5 3l14 7-6 2-2 6z" />,
  hand: <path d="M8 12V5.5a1.5 1.5 0 013 0V11m0-1V4.5a1.5 1.5 0 013 0V11m0-4.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1a6 6 0 01-5-3l-2-4a1.5 1.5 0 012.5-1.5L8 14" />,
  pen: <><path d="M4 20l4-1 11-11a2.1 2.1 0 00-3-3L5 16z" /><path d="M14 7l3 3" /></>,
  highlighter: <><path d="M9 14l6-6 3 3-6 6H9z" /><path d="M9 17l-3 3h5M14 7l1.5-1.5a1.5 1.5 0 012 0L19 7" /></>,
  eraser: <><path d="M4 16l9-9a2 2 0 013 0l3 3a2 2 0 010 3l-6 6H8z" /><path d="M8 20h12M10 10l6 6" /></>,
  laser: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2 2M16.4 16.4l2 2M5.6 18.4l2-2M16.4 7.6l2-2" /></>,
  lasso: <><path d="M12 5c5 0 8 2 8 5s-3 5-8 5-8-2-8-5 3-5 8-5z" /><path d="M9 15c-1 2-1 4 1 5s3-1 2-3" /></>,
  rect: <rect x="4" y="6" width="16" height="12" rx="1.5" />,
  ellipse: <ellipse cx="12" cy="12" rx="8" ry="6" />,
  triangle: <path d="M12 5l8 14H4z" />,
  diamond: <path d="M12 4l8 8-8 8-8-8z" />,
  star: <path d="M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5L12 16.3 7 19l1.1-5.5L4 9.7 9.6 9z" />,
  line: <path d="M5 19L19 5" />,
  arrow: <path d="M5 19L19 5M10 5h9v9" />,
  text: <path d="M6 7V5h12v2M12 5v14M9 19h6" />,
  sticky: <><path d="M5 5h14v9l-5 5H5z" /><path d="M14 19v-5h5" /></>,
  frame: <path d="M7 3v18M17 3v18M3 7h18M3 17h18" />,
  image: <><rect x="4" y="5" width="16" height="14" rx="1.5" /><circle cx="9" cy="10" r="1.5" /><path d="M5 17l5-4 3 3 3-2 3 3" /></>,
  figure: <><path d="M4 20V4M4 20h16" /><path d="M6 16c3 0 3-9 6-9s3 9 6 9" /></>,
  graph: <><path d="M4 20V4M4 20h16" /><path d="M7 15l4-5 3 3 5-7" /></>,
  geometry: <path d="M12 4l8 14H4z" />,
  scientific: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 8h8M8 12h2.5M13.5 12H16M8 16h2.5M13.5 16H16" /></>,
  probability: <><rect x="4" y="4" width="16" height="16" rx="2" /><circle cx="9" cy="9" r="1.2" /><circle cx="15" cy="9" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="9" cy="15" r="1.2" /><circle cx="15" cy="15" r="1.2" /></>,
  space: <><path d="M12 4l7 4v6l-7 4-7-4V8z" /><path d="M12 14V8M5 8l7 4 7-4" /></>,
  fix: <><path d="M5 15c0-5 4-9 9-9M14 6l3-1M14 6l1 3" /><rect x="11" y="13" width="8" height="6" rx="1" /></>,
  undo: <><path d="M9 7L4 12l5 5" /><path d="M4 12h9a5 5 0 010 10h-3" /></>,
  redo: <><path d="M15 7l5 5-5 5" /><path d="M20 12h-9a5 5 0 000 10h3" /></>,
  zoomIn: <><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4 4M8 11h6M11 8v6" /></>,
  zoomOut: <><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4 4M8 11h6" /></>,
  zoom100: <><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4 4M9 9l1-1v6" /><path d="M13 8v6" /></>,
  zoomFit: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  zoomSelection: <><circle cx="12" cy="12" r="3" /><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></>,
  page: <><path d="M7 3h8l4 4v14H7z" /><path d="M15 3v4h4" /></>,
  download: <><path d="M12 4v11M7 10l5 5 5-5" /><path d="M4 16v4h16v-4" /></>,
  // The style panel's choices.
  style: <><path d="M12 3a9 9 0 100 18c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a5 5 0 005-5c0-4-4-7.2-9-7.2z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10.5" cy="7" r="1" /><circle cx="15" cy="8" r="1" /></>,
  'fill-solid': <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none" />,
  'fill-hatch': <><rect x="5" y="5" width="14" height="14" rx="2" /><path d="M5 13l8-8M5 19L19 5M11 19l8-8" /></>,
  'fill-crosshatch': <><rect x="5" y="5" width="14" height="14" rx="2" /><path d="M5 13l8-8M5 19L19 5M11 19l8-8M11 5l8 8M5 5l14 14M5 11l8 8" /></>,
  'dash-solid': <path d="M4 12h16" />,
  'dash-dashed': <path d="M4 12h4M10 12h4M16 12h4" />,
  'dash-dotted': <path d="M4 12h.01M8 12h.01M12 12h.01M16 12h.01M20 12h.01" strokeWidth="2.6" />,
  'nib-pen': <path d="M4 17c3-5 5 2 8-3s5 1 8-4" />,
  'nib-marker': <path d="M4 17c3-5 5 2 8-3s5 1 8-4" strokeWidth="3.6" />,
  'nib-pencil': <path d="M4 17c3-5 5 2 8-3s5 1 8-4" strokeDasharray="1.4 1.6" />,
  collapse: <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />,
  rail: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M15 4v16" /></>,
  // Selection bar icons.
  duplicate: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></>,
  group: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><path d="M14 6h4a2 2 0 012 2v2M10 18H6a2 2 0 01-2-2v-2" /></>,
  ungroup: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><path d="M14 5h2M20 9v2M4 13v2M8 19h2" /></>,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 018 0v4" /></>,
  unlock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 017.5-1.9" /></>,
  flipH: <><path d="M12 3v18" strokeDasharray="2 2" /><path d="M8 7L4 12l4 5V7z" /><path d="M16 7l4 5-4 5V7z" /></>,
  flipV: <><path d="M3 12h18" strokeDasharray="2 2" /><path d="M7 8l5-4 5 4H7z" /><path d="M7 16l5 4 5-4H7z" /></>,
  front: <><rect x="9" y="9" width="11" height="11" rx="2" fill="currentColor" fillOpacity="0.14" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></>,
  back: <><rect x="4" y="4" width="11" height="11" rx="2" /><path d="M15 9h5a2 2 0 012 2v9a2 2 0 01-2 2h-9a2 2 0 01-2-2v-5" strokeDasharray="2 2" /></>,
  align: <><path d="M4 4v16" /><rect x="8" y="6" width="12" height="4" rx="1" /><rect x="8" y="14" width="8" height="4" rx="1" /></>,
  sliders: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2.2" fill="currentColor" /><circle cx="15" cy="17" r="2.2" fill="currentColor" /></>,
  trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a2 2 0 002 2h6a2 2 0 002-2l1-13M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3" /></>,
}

/** A tool or action icon by its SDK id; nothing for an id it does not know (a host's own tool). */
export function BoardToolIcon({ id, ...props }: SVGProps<SVGSVGElement> & { id: string }) {
  const inner = paths[id]
  if (!inner) return null
  return <svg aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" {...props}>{inner}</svg>
}
