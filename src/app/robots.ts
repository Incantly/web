import type { MetadataRoute } from 'next'
import { siteUrl } from '../lib/brand/siteMetadata'

/**
 * Everything public may be crawled. App screens and sign-in pages are kept out of results with a
 * noindex tag instead of a Disallow line, because crawlers can't see that tag on a blocked page.
 */
export default function robots(): MetadataRoute.Robots {
  const publicRules = { allow: '/', disallow: ['/api/', '/v1/'] }
  return {
    rules: [
      { userAgent: '*', ...publicRules },
      { userAgent: 'Googlebot', ...publicRules },
      { userAgent: 'Bingbot', ...publicRules },
      { userAgent: 'OAI-SearchBot', ...publicRules },
      { userAgent: 'ChatGPT-User', ...publicRules },
      { userAgent: 'PerplexityBot', ...publicRules },
      { userAgent: 'ClaudeBot', ...publicRules },
    ],
    sitemap: new URL('/sitemap.xml', siteUrl).href,
    host: siteUrl.origin,
  }
}
