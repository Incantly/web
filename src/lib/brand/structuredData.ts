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
  const faqItems = [
    { q: 'Is tax included?', a: 'No. Prices are before tax; tax for your country is added at checkout.' },
    { q: 'Can I cancel anytime?', a: 'Yes. You keep your plan until the end of the period you paid for, then move to Free. Nothing is deleted.' },
    { q: 'Can I get a refund?', a: 'Yes, a full refund within 5 days of a payment. A refund ends the paid plan straight away.' },
    { q: 'What happens if a payment fails?', a: 'You keep access for 2 days while we retry. Update your card from Manage billing.' },
    { q: 'What happens to my files if I downgrade?', a: 'They stay. If you are over a Free limit, new uploads pause until you are under it or upgrade.' },
    { q: 'How does AI usage reset?', a: 'Every 4 hours and every week, automatically. You can always see how much you have used.' },
    { q: 'Who handles payments?', a: 'Polar, our payment provider and merchant of record. Receipts and invoices come from Polar.' },
  ]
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
        description: siteDescription,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        offers: [
          {
            '@type': 'Offer',
            name: 'Free',
            description: 'Free to start with living notes, boards, interactive figures, and core AI study tools.',
            price: '0',
            priceCurrency: 'USD',
            url: url('/pricing'),
          },
          {
            '@type': 'Offer',
            name: 'Pro',
            description: 'More AI usage, storage, lecture transcription, and sharing. $8/month monthly or $6/month billed yearly ($72/year).',
            price: '8',
            priceCurrency: 'USD',
            url: url('/pricing'),
          },
          {
            '@type': 'Offer',
            name: 'Max',
            description: 'Highest AI capacity, storage, transcription, and collaboration limits. $20/month monthly or $15/month billed yearly ($180/year).',
            price: '20',
            priceCurrency: 'USD',
            url: url('/pricing'),
          },
        ],
      },
      {
        '@type': 'FAQPage',
        '@id': url('/pricing#faq'),
        mainEntity: faqItems.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
    ],
  }
}

/** Serialises for a `<script type="application/ld+json">`, escaping `<` so content can't close the tag. */
export function jsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
