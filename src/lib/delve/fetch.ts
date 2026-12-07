/**
 * The fetch wrapper that lets a Bluesky app talk to Delvetown. See
 * `./install` for where it goes in front of `globalThis.fetch`.
 */
import {
  getGroupedNotifications,
  GROUPED_NOTIFICATIONS_METHOD,
} from './groupedNotifications'
import {
  isXrpcUrl,
  translateRequest,
  translateResponse,
  xrpcMethod,
} from './namespace'

/**
 * Hosts that only serve Bluesky's own app: usage metrics, feature flags, IP
 * geolocation, live events and remote config. A Delvetown app has no business
 * telling Bluesky who its users are, so these get an empty "not found" answer
 * without touching the network. Every caller already falls back to defaults
 * when these services are unreachable.
 */
const BLUESKY_ONLY_HOSTS = new Set([
  'events.bsky.app',
  'ip.bsky.app',
  'live-events.workers.bsky.app',
  'app-config.workers.bsky.app',
  'video.bsky.app',
  'api.bsky.chat',
  'gifs.bsky.app',
])

/**
 * Methods Delvetown's servers don't run (GroveResearch/at_mcp,
 * lib/at_mcp/endpoints.ex). Answering them here, in the app's own names,
 * keeps a town account's chat or push calls from ever being forwarded to
 * Bluesky's services, and saves a round trip for a known "no".
 */
const UNSERVED_PREFIXES = ['chat.bsky.', 'app.bsky.video.']
const UNSERVED_METHODS = new Set([
  'app.bsky.unspecced.getTrends',
  'app.bsky.unspecced.getTrendingTopics',
  'app.bsky.unspecced.getSuggestedUsers',
  'app.bsky.unspecced.getSuggestedFeeds',
  'app.bsky.actor.link',
  'app.bsky.notification.registerPush',
  'app.bsky.notification.unregisterPush',
])

export function isUnservedMethod(method: string | undefined): boolean {
  if (!method) return false
  return (
    UNSERVED_METHODS.has(method) ||
    UNSERVED_PREFIXES.some(prefix => method.startsWith(prefix))
  )
}

function notImplemented(): Response {
  return new Response(
    JSON.stringify({
      error: 'MethodNotImplemented',
      message: 'Delvetown does not run this feature',
    }),
    {status: 501, headers: {'content-type': 'application/json'}},
  )
}

function urlOf(input: RequestInfo | URL): URL | undefined {
  try {
    return new URL(
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    )
  } catch {
    return undefined
  }
}

/**
 * The headers and abort signal a request goes out with. As in `fetch`,
 * `init.headers` replace a `Request`'s own headers rather than adding to them.
 */
function requestHeaders(input: RequestInfo | URL, init?: RequestInit) {
  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined),
  )
  headers.delete('content-length')
  const signal =
    init?.signal ?? (input instanceof Request ? input.signal : undefined)
  return {headers, signal}
}

/**
 * Wraps a fetch so Bluesky-only hosts get an empty answer, methods Delvetown
 * doesn't run get a 501, and every other XRPC call is translated between the
 * app's `app.bsky` names and Delvetown's `town.delve` names.
 *
 * `getGroupedNotifications`, which Delvetown doesn't run but the
 * Notifications screen needs, is answered here from calls it does run (see
 * `./groupedNotifications`). Those calls go back through this same wrapper,
 * so they're translated like any other.
 */
export function createDelveFetch(base: typeof fetch): typeof fetch {
  const delveFetch: typeof fetch = async (input, init) => {
    const url = urlOf(input)
    if (url && BLUESKY_ONLY_HOSTS.has(url.host)) {
      return new Response('{}', {
        status: 404,
        headers: {'content-type': 'application/json'},
      })
    }
    if (!url || !isXrpcUrl(input)) {
      return base(input, init)
    }
    const method = xrpcMethod(url) ?? undefined
    if (method === GROUPED_NOTIFICATIONS_METHOD) {
      return getGroupedNotifications(
        {url, ...requestHeaders(input, init)},
        delveFetch,
      )
    }
    if (isUnservedMethod(method)) {
      return notImplemented()
    }
    const [nextInput, nextInit] = translateRequest(input, init)
    const res = await base(nextInput, nextInit)
    return translateResponse(res)
  }
  return delveFetch
}
