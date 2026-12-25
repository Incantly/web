'use client'

import { AppIcon, type IconName } from '../AppIcon'

export type StatusIconState =
  | 'READY'
  | 'COMPLETED'
  | 'PROCESSING'
  | 'GENERATING'
  | 'RUNNING'
  | 'PENDING'
  | 'QUEUED'
  | 'PARTIALLY_READY'
  | 'ATTENTION'
  | 'FAILED'
  | 'QUARANTINED'
  | 'ARCHIVED'
  | 'DELETED'
  | 'AWAITING_PROCESSOR'

interface StatusVisual {
  defaultLabel: string
  circleClass: string
  icon?: IconName
  spinner?: boolean
  strokeWidth?: number
}

const STATUS_VISUALS: Record<StatusIconState, StatusVisual> = {
  READY: { defaultLabel: 'Ready', circleClass: 'bg-[#2B62D9] text-white', icon: 'check', strokeWidth: 2.5 },
  COMPLETED: { defaultLabel: 'Ready', circleClass: 'bg-[#2B62D9] text-white', icon: 'check', strokeWidth: 2.5 },
  PROCESSING: { defaultLabel: 'Processing', circleClass: 'bg-surface text-muted', spinner: true },
  GENERATING: { defaultLabel: 'Generating', circleClass: 'bg-surface text-muted', spinner: true },
  RUNNING: { defaultLabel: 'Running', circleClass: 'bg-surface text-muted', spinner: true },
  PENDING: { defaultLabel: 'Waiting', circleClass: 'bg-surface text-muted', icon: 'clock', strokeWidth: 2 },
  QUEUED: { defaultLabel: 'Queued', circleClass: 'bg-surface text-muted', icon: 'clock', strokeWidth: 2 },
  PARTIALLY_READY: { defaultLabel: 'Partly ready', circleClass: 'bg-[#F59E0B]/15 text-[#D97706]', icon: 'checkCircle', strokeWidth: 2 },
  ATTENTION: { defaultLabel: 'Needs attention', circleClass: 'bg-[#F59E0B]/15 text-[#D97706]', icon: 'alert', strokeWidth: 2 },
  FAILED: { defaultLabel: 'Failed', circleClass: 'bg-danger-surface text-danger', icon: 'alert', strokeWidth: 2 },
  QUARANTINED: { defaultLabel: 'Blocked', circleClass: 'bg-danger-surface text-danger', icon: 'close', strokeWidth: 2 },
  ARCHIVED: { defaultLabel: 'Archived', circleClass: 'bg-surface text-subtle', icon: 'archive', strokeWidth: 2 },
  DELETED: { defaultLabel: 'Deleted', circleClass: 'bg-surface text-subtle', icon: 'trash', strokeWidth: 2 },
  AWAITING_PROCESSOR: { defaultLabel: 'Not searchable', circleClass: 'bg-surface text-subtle', icon: 'minus', strokeWidth: 2.2 },
}

/**
 * Reusable icon-only workspace status badge with distinct icon/color per stage and hover tooltip.
 * Used across Library sources, Study materials, Artifacts, and any list showing live state.
 */
export function StatusIcon({
  status,
  label,
  size = 'md',
  tooltipAlign = 'right',
}: {
  status: StatusIconState | string
  label?: string
  size?: 'sm' | 'md'
  tooltipAlign?: 'left' | 'center' | 'right'
}) {
  const visual = STATUS_VISUALS[status as StatusIconState] ?? STATUS_VISUALS.PENDING
  const text = label ?? visual.defaultLabel
  const circleSize = size === 'sm' ? 'size-6' : 'size-7'
  const iconSize = size === 'sm' ? 'size-3' : 'size-3.5'
  const tipPos =
    tooltipAlign === 'left'
      ? 'left-0'
      : tooltipAlign === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'right-0'

  return (
    <span className="group/st relative inline-flex shrink-0 items-center" title={text} aria-label={text}>
      <span
        aria-hidden="true"
        className={`grid ${circleSize} shrink-0 place-items-center rounded-full transition-colors duration-200 ${visual.circleClass}`}
      >
        {visual.spinner ? (
          <span className={`${iconSize} animate-spin rounded-full border-2 border-default border-t-[#2B62D9] motion-reduce:animate-none`} />
        ) : (
          <AppIcon name={visual.icon ?? 'clock'} className={iconSize} strokeWidth={visual.strokeWidth ?? 2} />
        )}
      </span>
      <span
        role="tooltip"
        className={`pointer-events-none absolute ${tipPos} top-full z-30 mt-1.5 w-max rounded-lg border border-default bg-raised px-2 py-1 text-xs font-medium text-foreground opacity-0 shadow-md transition-opacity duration-150 group-hover/st:opacity-100`}
      >
        {text}
      </span>
    </span>
  )
}
