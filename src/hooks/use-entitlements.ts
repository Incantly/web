'use client'

import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { createFeatureContext, useFeatureContext } from '@/components/product/features/createFeatureContext'
import { useCurrentUser } from '@/components/product/SessionGate'
import {
  buildEntitlementRows,
  entitlementsPlanLabel,
  type EntitlementMeterRow,
} from '@/components/product/workspace/entitlementsModel'
import { entitlementsApi, entitlementsKeys, type EntitlementsUsage } from '@/lib/api/entitlements'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'

const ENTITLEMENTS_POLL_MS = 60_000

export type EntitlementsValue = {
  usage: EntitlementsUsage | null
  planLabel: string
  rows: EntitlementMeterRow[]
  upgradePlan: 'PRO' | 'MAX' | null
  loading: boolean
  error: unknown
  retry: () => void
}

export const EntitlementsContext = createFeatureContext<EntitlementsValue>('Entitlements')

/**
 * `/v1/entitlements/usage` in the workspace: live collaboration minutes,
 * comment quota, plan tier, and upgrade hint. Polls at most once per minute
 * while Settings is open. Runs once, in `EntitlementsProvider`.
 */
export function useEntitlementsState(): EntitlementsValue {
  const user = useCurrentUser()
  const { settingsOpen } = useWorkspaceUI()
  const query = useQuery({
    queryKey: entitlementsKeys.usage(user.id),
    queryFn: ({ signal }) => entitlementsApi.usage(signal),
    enabled: settingsOpen,
    refetchInterval: settingsOpen ? ENTITLEMENTS_POLL_MS : false,
    staleTime: ENTITLEMENTS_POLL_MS,
    meta: { silentErrors: true },
  })

  return useMemo<EntitlementsValue>(() => {
    const data = query.data ?? null
    return {
      usage: data,
      planLabel: data ? entitlementsPlanLabel(data.plan) : '',
      rows: data ? buildEntitlementRows(data) : [],
      upgradePlan: data?.upgrade?.plan ?? null,
      loading: query.isPending && query.fetchStatus !== 'idle',
      error: query.isError ? query.error : null,
      retry: () => void query.refetch(),
    }
  }, [query])
}

/** Collaboration usage and plan entitlements. Must be used inside `WorkspaceProviders`. */
export function useEntitlements(): EntitlementsValue {
  return useFeatureContext(EntitlementsContext)
}
