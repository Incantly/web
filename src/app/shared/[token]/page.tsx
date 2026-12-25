import type { Metadata } from 'next'
import { noIndex } from '../../../lib/brand/siteMetadata'
import { Workspace } from '../../../components/product/Workspace'
import { viewFromSearchParams } from '../../../components/product/workspace/viewUrl'

export const metadata: Metadata = { title: 'Shared note · Incantly', ...noIndex }

/**
 * A share link opens the normal workspace around the linked note (read-only).
 * The session gate signs visitors in first and returns them to this URL.
 * The token comes from the route, lives in memory only, and is never stored.
 */
export default async function SharedPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ token }, rawSearch] = await Promise.all([params, searchParams])
  const { view } = viewFromSearchParams(rawSearch)
  return <Workspace sharedToken={token} initialView={view === 'home' ? 'note:shared' : view} />
}
