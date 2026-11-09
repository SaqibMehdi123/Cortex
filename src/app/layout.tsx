import type { Metadata, Viewport } from "next";
import { Inter, Geist_Mono, Literata, Newsreader } from "next/font/google";
import { Analytics } from "@vercel/analytics/react";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { ThemeProvider } from "@/components/theme-provider";
import {
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_URL,
} from "@/lib/site";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
});

// Editorial display serif, page titles, wordmark, key numbers
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME}, Your AI Second Brain for Reading, Notes & Goals`,
    template: `%s, ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  applicationName: SITE_NAME,
  // Google Search Console ownership verification (HTML-tag method).
  // Token: DpLBAgxwpBZDdfhNN8O71TNcRgFFa0g95V9iImRJ8vI
  verification: {
    google: "DpLBAgxwpBZDdfhNN8O71TNcRgFFa0g95V9iImRJ8vI",
  },
  // Favicon: app/icon.svg (the Cortex mark) is served automatically by Next.js
  openGraph: {
    type: "website",
    url: "/",
    siteName: SITE_NAME,
    title: `${SITE_NAME}, ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME}, ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  category: "productivity",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAFAFA" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0A0A" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${geistMono.variable} ${literata.variable} ${newsreader.variable} antialiased bg-background text-foreground`}
      >
        {/* Client error reporting: uncaught errors and rejections POST to
            /api/client-error, which emails the operator (throttled, capped;
            see src/lib/error-alert.ts). Capped at 5 reports per page load so
            a broken page can never loop. No-ops when nothing is configured. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var n=0;function p(d){if(n>=5)return;n++;try{fetch('/api/client-error',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d),keepalive:true}).catch(function(){})}catch(e){}}window.addEventListener('error',function(e){p({message:(e&&e.message)||'script error',stack:e&&e.error&&e.error.stack,path:location.pathname})});window.addEventListener('unhandledrejection',function(e){var r=e&&e.reason;p({message:(r&&(r.message||String(r)))||'unhandled rejection',stack:r&&r.stack,path:location.pathname})})})();`,
          }}
        />
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
