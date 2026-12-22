import { legalEntity } from '../legal/company'
import { siteDescription, siteName, siteUrl, socialProfiles } from './siteMetadata'

/**
 * schema.org data describing Incantly to search engines: who makes it (Organization), the site
 * (WebSite, which gives Google its site name), and the product (SoftwareApplication). Company details
 * come from `legalEntity`, so filling in the address there updates this too.
 */

const url = (path: string) => new URL(path, siteUrl).href
const ids = { organization: url('/#organization'), website: url('/#website'), app: url('/#app') }

export function homeStructuredData() {
  const logo = { '@type': 'ImageObject', url: url('/apple-icon.png'), width: 180, height: 180 }
  const address = legalEntity.registeredAddress
    ? { '@type': 'PostalAddress', streetAddress: legalEntity.registeredAddress, addressCountry: 'NG' }
    : undefined
  const contacts = [
    legalEntity.supportEmail && { '@type': 'ContactPoint', contactType: 'customer support', email: legalEntity.supportEmail },
    legalEntity.privacyEmail && { '@type': 'ContactPoint', contactType: 'privacy', email: legalEntity.privacyEmail },
  ].filter(Boolean)

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': ids.organization,
        name: siteName,
        legalName: legalEntity.company,
        url: url('/'),
        logo,
        image: url('/opengraph-image'),
        description: siteDescription,
        ...(address ? { address } : {}),
        ...(contacts.length ? { contactPoint: contacts } : {}),
        ...(socialProfiles.length ? { sameAs: socialProfiles } : {}),
      },
      {
        '@type': 'WebSite',
        '@id': ids.website,
        name: siteName,
        alternateName: `${siteName} by ${legalEntity.company}`,
        url: url('/'),
        description: siteDescription,
        inLanguage: 'en',
        publisher: { '@id': ids.organization },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': ids.app,
        name: siteName,
        url: url('/'),
        description: siteDescription,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        image: url('/opengraph-image'),
        publisher: { '@id': ids.organization },
      },
    ],
  }
}

export function pricingStructuredData() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url('/pricing#webpage'),
        url: url('/pricing'),
        name: `Pricing · ${siteName}`,
        description: 'Incantly is free to start. Pro and Max add more AI, storage, lecture transcription and sharing.',
        isPartOf: { '@id': ids.website },
        inLanguage: 'en',
      },
      {
        '@type': 'SoftwareApplication',
        '@id': ids.app,
        name: siteName,
        url: url('/'),
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        offers: [
          { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'USD', url: url('/pricing') },
          { '@type': 'Offer', name: 'Pro', price: '8', priceCurrency: 'USD', url: url('/pricing') },
          { '@type': 'Offer', name: 'Max', price: '20', priceCurrency: 'USD', url: url('/pricing') },
        ],
      },
    ],
  }
}

/** Serialises for a `<script type="application/ld+json">`, escaping `<` so content can't close the tag. */
export function jsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
