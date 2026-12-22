'use client'

import { useState } from 'react'
import { AppIcon, type IconName } from './AppIcon'

/**
 * Extracts a safe public hostname from an external HTTP(S) URL or bare host string.
 * Returns null for localhost, IP literals, or malformed inputs.
 */
export function extractPublicHost(input?: string | null): string | null {
  if (!input) return null
  const trimmed = input.trim()
  if (!trimmed) return null
  let host = trimmed
  if (trimmed.includes('://')) {
    try {
      const parsed = new URL(trimmed)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
      host = parsed.hostname
    } catch {
      return null
    }
  }
  host = host.toLowerCase().replace(/\.$/, '')
  if (!host || host === 'localhost' || !host.includes('.')) return null
  // Reject IPv4/IPv6 literals or unsafe characters
  if (/^[\d.:[\]]+$/.test(host) || !/^[a-z0-9.-]+$/.test(host)) return null
  return host
}

/**
 * Renders the company/website favicon for an external URL or hostname, falling back
 * cleanly to the default `AppIcon` if no valid host exists or the favicon fails to load.
 */
export function SiteFavicon({
  url,
  host,
  fallbackIcon = 'globe',
  className = 'size-4',
}: {
  url?: string | null
  host?: string | null
  fallbackIcon?: IconName
  className?: string
}) {
  const domain = extractPublicHost(url) ?? extractPublicHost(host)
  const [failedDomain, setFailedDomain] = useState<string | null>(null)

  if (!domain || failedDomain === domain) {
    return <AppIcon name={fallbackIcon} className={className} />
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailedDomain(domain)}
      className={`${className} rounded-[3px] object-contain`}
    />
  )
}
