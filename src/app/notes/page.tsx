import type { Metadata } from 'next'
import { noIndex } from '../../lib/brand/siteMetadata'
import { Workspace } from '../../components/product/Workspace'
import { viewFromSearchParams } from '../../components/product/workspace/viewUrl'

export const metadata: Metadata = { title: 'Notes · Incantly', ...noIndex }

export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { view } = viewFromSearchParams(await searchParams)
  return <Workspace initialView={view} />
}
