import { apiFetch } from './client'

export type NoteAutocompleteRequest = {
  prefix: string
  suffix?: string
  noteTitle?: string
}

export type NoteAutocompleteResponse = {
  completion: string
  cached: boolean
}

const id = (value: string) => encodeURIComponent(value)

export const autocompleteApi = {
  /**
   * Low-latency inline ghost-text completion. Uses `maxAttempts: 1` so stale
   * or transient autocomplete errors fail silently instead of piling up retries.
   */
  async complete(
    noteId: string,
    body: NoteAutocompleteRequest,
    signal?: AbortSignal,
  ): Promise<NoteAutocompleteResponse> {
    return (
      await apiFetch<NoteAutocompleteResponse>(
        `/v1/notes/${id(noteId)}/autocomplete`,
        {
          method: 'POST',
          body,
          signal,
          maxAttempts: 1,
        },
      )
    ).data
  },
}
