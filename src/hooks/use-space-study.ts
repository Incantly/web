'use client'

import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'
import { useCurrentUser } from '@/components/product/SessionGate'
import { artifactListCursor, artifactOpenView } from '@/components/product/workspace/artifactModel'
import type { SortDirection } from '@/components/product/workspace/homeModel'
import type { SpaceRecord } from '@/components/product/workspace/model'
import { nextStudySort, sortStudyItems, studyMoveTargets, type StudySort } from '@/components/product/workspace/studyModel'
import type { ListStatus } from '@/components/product/workspace/views'
import { artifactKey } from '@/hooks/use-artifacts'
import { useNavigation } from '@/hooks/use-navigation'
import { useSpaces } from '@/hooks/use-spaces'
import { artifactsApi, type Artifact } from '@/lib/api/artifacts'

/** Under the shared `artifacts-list` prefix, so every generation or archive that refreshes the lists refreshes this tab too. */
export const spaceStudyKey = (userId: string, spaceId: string) => ['artifacts-list', userId, 'space', spaceId] as const

export type SpaceStudyValue = {
  items: Artifact[]
  /** Null while the first page loads. */
  count: number | null
  status: ListStatus
  sort: { by: StudySort; dir: SortDirection }
  sortBy: (by: StudySort) => void
  open: (artifact: Pick<Artifact, 'id' | 'type'>) => void
  /** Active Spaces other than this one, for Move to Space. */
  moveTargets: SpaceRecord[]
  moveTo: (artifactId: string, spaceId: string) => void
  archive: (artifactId: string) => void
  /** The artifact a move or archive is running for, so its row can disable its menu. */
  busyId: string | null
}

/** One Space's Study tab: its roadmaps, decks, quizzes, guides and lesson plans, sortable, with open, move and archive. */
export function useSpaceStudy(spaceId: string): SpaceStudyValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { navigate } = useNavigation()
  const { spaces } = useSpaces()
  const [sort, setSort] = useState<{ by: StudySort; dir: SortDirection }>({ by: 'updated', dir: 'desc' })

  const query = useInfiniteQuery({
    queryKey: spaceStudyKey(user.id, spaceId),
    queryFn: ({ signal, pageParam }) => artifactsApi.list({ spaceId, ...(pageParam ? { cursor: pageParam } : {}) }, signal),
    initialPageParam: '',
    getNextPageParam: (last) => artifactListCursor(last) ?? undefined,
    meta: { silentErrors: true },
  })
  const loaded = useMemo(() => (query.data?.pages ?? []).flatMap((page) => page.items), [query.data])
  const items = useMemo(() => sortStudyItems(loaded, sort.by, sort.dir), [loaded, sort])

  const refresh = useCallback((artifact: Artifact) => {
    client.setQueryData<Artifact>(artifactKey(user.id, artifact.id), artifact)
    void client.invalidateQueries({ queryKey: ['artifacts-list', user.id] })
  }, [client, user.id])
  const move = useMutation({
    mutationFn: ({ artifactId, target }: { artifactId: string; target: string }) => artifactsApi.update(artifactId, { spaceId: target }),
    onSuccess: refresh,
  })
  const archiveMutation = useMutation({ mutationFn: (artifactId: string) => artifactsApi.archive(artifactId), onSuccess: refresh })

  const sortBy = useCallback((by: StudySort) => setSort((current) => nextStudySort(current, by)), [])
  const open = useCallback((artifact: Pick<Artifact, 'id' | 'type'>) => navigate(artifactOpenView(artifact)), [navigate])
  const { mutate: moveMutate } = move
  const { mutate: archiveMutate } = archiveMutation
  const moveTo = useCallback((artifactId: string, target: string) => moveMutate({ artifactId, target }), [moveMutate])
  const archive = useCallback((artifactId: string) => archiveMutate(artifactId), [archiveMutate])
  const moveTargets = useMemo(() => studyMoveTargets(spaces, spaceId), [spaces, spaceId])
  const busyId = move.isPending ? move.variables?.artifactId ?? null : archiveMutation.isPending ? archiveMutation.variables ?? null : null

  return useMemo<SpaceStudyValue>(() => ({
    items,
    count: query.isPending ? null : loaded.length,
    status: {
      loading: query.isPending,
      error: query.isError ? query.error : null,
      retry: () => void query.refetch(),
      hasMore: query.hasNextPage,
      loadMore: () => void query.fetchNextPage(),
      loadingMore: query.isFetchingNextPage,
    },
    sort,
    sortBy,
    open,
    moveTargets,
    moveTo,
    archive,
    busyId,
  }), [items, loaded.length, query, sort, sortBy, open, moveTargets, moveTo, archive, busyId])
}
