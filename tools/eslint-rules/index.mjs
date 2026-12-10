import { noConfirmDialogSyncReset, noFlagSoup, stateTableRefuses } from './state.mjs'
import { noRawHtmlInjection, noUnsafeHref, noUnsafeRedirect, noUnscopedQueryKey } from './security.mjs'
import { noAiCredit, noDirectV1Fetch, noRawColors } from './architecture.mjs'

export const incantlyPlugin = {
  meta: { name: 'incantly' },
  rules: {
    'no-flag-soup': noFlagSoup,
    'state-table-refuses': stateTableRefuses,
    'no-confirm-dialog-sync-reset': noConfirmDialogSyncReset,
    'no-unsafe-href': noUnsafeHref,
    'no-unsafe-redirect': noUnsafeRedirect,
    'no-raw-html-injection': noRawHtmlInjection,
    'no-unscoped-query-key': noUnscopedQueryKey,
    'no-direct-v1-fetch': noDirectV1Fetch,
    'no-raw-colors': noRawColors,
    'no-ai-credit': noAiCredit,
  },
}

export default incantlyPlugin
