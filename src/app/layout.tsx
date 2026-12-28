import type { Metadata } from 'next'
import { CookieConsent } from '../components/consent/CookieConsent'
import { pageMetadata, siteDescription, siteName, siteTitle, siteUrl } from '../lib/brand/siteMetadata'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: siteUrl,
  applicationName: siteName,
  ...pageMetadata({ title: siteTitle, description: siteDescription }),
}

// Prevents a light flash on hard reload when Notes/Workspace is in Dark mode (or System is dark).
const WORKSPACE_THEME_BOOT = `(function(){try{var p=location.pathname;if(!/^\\/(notes|workspace|dashboard|shared)(\\/|$)/.test(p))return;var v=localStorage.getItem('incantly:workspace-theme');var d=v==='dark'||((!v||v==='system')&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.workspaceTheme=d?'dark':'light';}catch(e){}})();`

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="bg-canvas" suppressHydrationWarning>
      <head>
        <link rel="alternate" type="text/plain" href="/llms.txt" title="LLMs.txt" />
        <script
          id="workspace-theme-boot"
          dangerouslySetInnerHTML={{ __html: WORKSPACE_THEME_BOOT }}
        />
      </head>
      <body className="min-w-[20rem] bg-canvas font-sans text-foreground antialiased" suppressHydrationWarning>
        {children}
        <CookieConsent />
      </body>
    </html>
  )
}
