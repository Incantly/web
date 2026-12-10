export interface SafeUrlOptions {
  /** Allow `http:` in addition to `https:` (default true for external citations; set false for redirects). */
  allowHttp?: boolean
  /** Optional allowlist of exact hostnames or suffixes (e.g. `'.polar.sh'`). */
  allowedHosts?: readonly string[]
}

/**
 * Validates an untrusted external URL before rendering in `<a href>` or navigating
 * via `window.location.assign`. Rejects `javascript:`, `data:`, `vbscript:`,
 * control characters, and protocol-relative URLs.
 */
export function safeExternalUrl(raw: string | null | undefined, options: SafeUrlOptions = {}): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.startsWith('//') || /[\u0000-\u001f\u007f]/.test(trimmed)) return null
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  const allowHttp = options.allowHttp ?? true
  const protocolOk = parsed.protocol === 'https:' || (allowHttp && parsed.protocol === 'http:')
  if (!protocolOk) return null
  if (options.allowedHosts?.length) {
    const host = parsed.hostname.toLowerCase()
    const ok = options.allowedHosts.some((entry) => {
      const rule = entry.toLowerCase()
      return rule.startsWith('.') ? host === rule.slice(1) || host.endsWith(rule) : host === rule
    })
    if (!ok) return null
  }
  return parsed.href
}

/** Validates a safe same-origin relative path (e.g., `/notes/123` or `#section`). */
export function safeRelativePath(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.startsWith('//') || /[\u0000-\u001f\u007f]/.test(trimmed)) return null
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return trimmed
  return null
}
