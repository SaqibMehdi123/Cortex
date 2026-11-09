import { NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth'

// Gate the whole app behind a valid session:
//  - pages redirect to /login (with a ?next= hint back)
//  - API routes get a clean 401
// Excluded: the auth pages themselves, the auth endpoints, the Google OAuth
// integration routes (their callback must work independently), and static files.

const PUBLIC_PAGES = new Set(['/', '/login', '/signup', '/verify', '/forgot-password', '/privacy', '/terms', '/refund', '/pricing'])
const PUBLIC_APIS = [
  '/api/auth/register',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/google',
  '/api/auth/verify-email',
  '/api/auth/resend-code',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  // pre-login code screens check whether the server can deliver email at all
  '/api/auth/mail-status',
  // one-click demo session (DEMO user, rate-limited inside the route)
  '/api/auth/demo',
  // browser error reports, length-capped and rate-limited inside the route
  '/api/client-error',
  // operator diagnostic, booleans only, never secrets (see src/app/api/ops/health)
  '/api/ops/health',
  // operator diagnostic, fixed public URL, no user input, rate-limited
  '/api/ops/url-import-probe',
  // the 9 AM scheduler has no session cookie, it authenticates itself with
  // CRON_SECRET inside the route (src/app/api/cron/morning), so the session
  // gate must not intercept it
  '/api/cron/morning',
  // daily feed sync (scholarships & exchange programmes), same CRON_SECRET contract
  '/api/cron/feeds',
  // daily demo-content reset, same CRON_SECRET contract
  '/api/cron/reset-demo',
  // payment webhooks authenticate via provider signatures, not sessions
  '/api/billing/webhook',
]

// Known search/social crawlers never receive the login redirect. Search
// Console flags gated pages (like /app, linked from the landing nav) as
// "Page with redirect", and such URLs can only clear from that report if
// crawlers stop seeing a 3xx on them. Private pages do not exist on the
// public web, so bots get an honest 404 with noindex instead, while real
// users keep the redirect and lose nothing.
const CRAWLER_UA =
  /Googlebot|Bingbot|DuckDuckBot|YandexBot|Baiduspider|Applebot|Slurp|facebookexternalhit|Twitterbot|LinkedInBot|WhatsApp|TelegramBot|Discordbot|Pinterestbot|Slackbot|SemrushBot|AhrefsBot|MJ12bot|dotbot/i

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  const isApi = pathname.startsWith('/api')
  const isPublicApi = PUBLIC_APIS.some((p) => pathname.startsWith(p))
  if (isApi && isPublicApi) return NextResponse.next()

  const session = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value)
  if (session) return NextResponse.next()

  if (isApi) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }
  if (PUBLIC_PAGES.has(pathname)) return NextResponse.next()

  if (CRAWLER_UA.test(req.headers.get('user-agent') ?? '')) {
    return new NextResponse(
      '<!doctype html><html><head><meta name="robots" content="noindex"><title>404</title></head><body><p>This page requires signing in and is not part of the public web.</p></body></html>',
      { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } },
    )
  }

  const login = new URL('/login', req.url)
  if (pathname !== '/') {
    // keep the query string, /app?view=career must land back on Career
    login.searchParams.set('next', `${pathname}${req.nextUrl.search}`)
  }
  return NextResponse.redirect(login)
}

export const config = {
  matcher: [
    // everything except Next internals, static assets, and the crawler/social
    // surface (robots, sitemap, PWA manifest + its PNG icons, OG image), those
    // MUST be reachable without a session or link previews, crawlers and the
    // Android install prompt break.
    // [0-9a-f]{32,64}.txt = IndexNow key files (Bing/DuckDuckGo fetch them
    // unauthenticated to validate instant-ping submissions). NOTE: there is
    // deliberately NO blanket *.txt rule, public text files must match this
    // narrow IndexNow pattern, not "anything ending in .txt".
    // The remaining file-extension rule covers every public/ asset (PNG icons,
    // svg logos, worker files…) without enumerating each one, no protected
    // route ends with these extensions (document files live under /api/…).
    // bcmap/pfb/ttf/wasm = the vendored pdf.js runtime assets (public/cmaps,
    // public/standard_fonts, public/wasm), fetched on demand by the Reader.
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|opengraph-image|twitter-image|apple-icon|pdf.worker|[0-9a-f]{32,64}\\.txt|.*\\.(?:png|jpe?g|gif|webp|avif|svg|ico|xml|webmanifest|bcmap|pfb|ttf|wasm)$).*)',
  ],
}
