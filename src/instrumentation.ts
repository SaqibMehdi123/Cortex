// Next.js instrumentation hook (src/instrumentation.ts, runs once per server
// process). Two jobs:
//
// 1. register() — process-level error handlers so uncaught failures on
//    self-hosted runs email the operator (src/lib/error-alert.ts).
// 2. onRequestError() — Next.js calls this for every unhandled server error
//    (route handlers, server components, server actions) with route context,
//    which is the single wiring point for "the site emails me when it breaks".
//
// Both import the alert lib dynamically so edge runs and builds never load it.

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { initErrorAlerts } = await import('@/lib/error-alert')
    initErrorAlerts()
  }
}

type ErrorRequest = {
  path?: string
  method?: string
}

type ErrorContext = {
  routerKind?: 'App Router' | 'Pages Router'
  routePath?: string
  routeType?: 'route' | 'render' | 'action' | 'middleware'
  revalidateReason?: 'build' | 'stale-after-revalidate' | undefined
}

export async function onRequestError(error: unknown, request: ErrorRequest, context: ErrorContext) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { reportError } = await import('@/lib/error-alert')
  await reportError('server', error, {
    path: request?.path,
    route: context?.routePath
      ? `${context.routePath} (${context.routeType ?? 'route'})`
      : undefined,
  })
}
