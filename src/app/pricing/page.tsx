import { IncantlyFooter } from '../../components/landing/Footer'
import { SiteHeader } from '../../components/landing/SiteHeader'
import { PricingApp } from '../../components/pricing/PricingApp'
import { PricingFaq } from '../../components/pricing/PricingFaq'
import { pageMetadata } from '../../lib/brand/siteMetadata'
import { jsonLd, pricingStructuredData } from '../../lib/brand/structuredData'

export const metadata = {
  ...pageMetadata({
    title: 'Pricing · Incantly',
    description: 'Incantly is free to start. Pro and Max add more AI, storage, lecture transcription and sharing.',
    path: '/pricing',
  }),
  robots: { index: true, follow: true },
}

export default function PricingPage() {
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(pricingStructuredData()) }} />
    <SiteHeader current="pricing" />
    <main className="bg-canvas">
      <PricingApp />
      <PricingFaq />
    </main>
    <IncantlyFooter />
  </>
}
