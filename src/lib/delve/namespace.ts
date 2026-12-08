/**
 * Delvetown speaks the same AT Protocol as Bluesky, but its application
 * lexicons live under `town.delve.*` where Bluesky's live under `app.bsky.*`.
 * The two sets are one substitution apart (Delvetown's lexicon source keeps
 * them side by side), so the app keeps its `app.bsky` code and this module
 * translates at the network edge:
 *
 * - outgoing XRPC method names, query params, record collections, `$type`s
 *   and AT-URIs move from `app.bsky` to `town.delve`;
 * - incoming JSON moves back, so the rest of the app sees ordinary Bluesky
 *   shapes.
 *
 * Follows and blocks are the exception. Delvetown keeps them in the shared
 * `app.bsky.graph.follow` and `app.bsky.graph.block` collections, so those
 * records pass through untouched (GroveResearch/at_mcp docs/delvetown.md,
 * "Follows and blocks").
 */

import {DELVE_APPVIEW_DID, DELVE_APPVIEW_URL, DELVE_PDS_URL} from './config'

export const BSKY_NS = 'app.bsky.'
export const TOWN_NS = 'town.delve.'

/**
 * Record collections Delvetown shares with Bluesky. Written in `app.bsky`
 * form; records of these types are never rewritten in either direction.
 */
export const SHARED_COLLECTIONS: ReadonlySet<string> = new Set([
  'app.bsky.graph.follow',
  'app.bsky.graph.block',
])

/**
 * Preferences live on the PDS for accounts Delvetown hosts, so these go
 * without the AppView proxy header there. For accounts hosted elsewhere the
 * AppView stores them, so the call needs that header (as at_mcp does). The
 * app reads preferences through its PDS client, which sends none, so it is
 * added here.
 */
const PREFERENCE_METHODS: ReadonlySet<string> = new Set([
  'town.delve.actor.getPreferences',
  'town.delve.actor.putPreferences',
])

const DELVE_PDS_HOST = new URL(DELVE_PDS_URL).host
const DELVE_APPVIEW_HOST = new URL(DELVE_APPVIEW_URL).host
const DELVE_APPVIEW_PROXY = `${DELVE_APPVIEW_DID}#bsky_appview`

type Direction = 'out' | 'in'

function isShared(nsid: string): boolean {
  const base = nsid.split('#')[0]
  return (
    SHARED_COLLECTIONS.has(base) ||
    SHARED_COLLECTIONS.has(BSKY_NS + base.slice(TOWN_NS.length))
  )
}

/**
 * Translate one NSID, with or without a `#fragment`. Shared collections stay
 * as they are on the way out.
 */
export function translateNsid(nsid: string, dir: Direction): string {
  if (dir === 'out') {
    if (!nsid.startsWith(BSKY_NS) || isShared(nsid)) return nsid
    return TOWN_NS + nsid.slice(BSKY_NS.length)
  }
  if (!nsid.startsWith(TOWN_NS)) return nsid
  return BSKY_NS + nsid.slice(TOWN_NS.length)
}

/**
 * Translate the collection segment of an AT-URI
 * (`at://<authority>/<collection>/<rkey>`). Anything else is returned as is.
 */
export function translateAtUri(uri: string, dir: Direction): string {
  if (!uri.startsWith('at://')) return uri
  const rest = uri.slice(5)
  const slash = rest.indexOf('/')
  if (slash === -1) return uri
  const authority = rest.slice(0, slash)
  const path = rest.slice(slash + 1)
  const next = path.indexOf('/')
  const collection = next === -1 ? path : path.slice(0, next)
  const tail = next === -1 ? '' : path.slice(next)
  const translated = translateNsid(collection, dir)
  if (translated === collection) return uri
  return `at://${authority}/${translated}${tail}`
}

const NSID_KEYS: ReadonlySet<string> = new Set(['$type', 'collection'])

/**
 * Walk a JSON value and translate `$type`s, `collection`s and AT-URIs. An
 * object whose `$type` is a shared collection (a follow or block record) is
 * left whole.
 */
export function translateJson(value: unknown, dir: Direction): unknown {
  if (typeof value === 'string') {
    return value.startsWith('at://') ? translateAtUri(value, dir) : value
  }
  if (Array.isArray(value)) {
    return value.map(v => translateJson(v, dir))
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    if (dir === 'out' && typeof obj.$type === 'string' && isShared(obj.$type)) {
      return value
    }
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(obj)) {
      const v = obj[key]
      if (NSID_KEYS.has(key) && typeof v === 'string') {
        out[key] = translateNsid(v, dir)
      } else {
        out[key] = translateJson(v, dir)
      }
    }
    return out
  }
  return value
}

/**
 * A PDS checks a record against its lexicon only when the write asks it to
 * (`validate: true`), and then refuses any record whose lexicon it doesn't
 * hold. Delvetown's PDS refuses posts that way ("Unknown lexicon type:
 * town.delve.feed.post"), so a write that names a town collection goes
 * without the flag and the PDS stores it unchecked, as it does for every
 * write delve.town's own agent tool makes (GroveResearch/at_mcp,
 * lib/at_mcp/atproto.ex: "AtMcp's own write calls omit it").
 */
function dropValidation(
  body: Record<string, unknown>,
): Record<string, unknown> {
  if (body.validate !== true) return body
  const {validate: _validate, ...rest} = body
  return rest
}

function writesTownCollection(body: Record<string, unknown>): boolean {
  const collections = Array.isArray(body.writes)
    ? body.writes.map(w => (w as Record<string, unknown>)?.collection)
    : [body.collection]
  return collections.some(c => typeof c === 'string' && c.startsWith(TOWN_NS))
}

/**
 * Record-writing calls name their collection beside the record. When that
 * collection is shared, the whole write (record included) stays as it is.
 */
function translateRepoBody(
  method: string,
  body: Record<string, unknown>,
): unknown {
  let out: Record<string, unknown>
  if (method === 'com.atproto.repo.applyWrites' && Array.isArray(body.writes)) {
    out = {
      ...body,
      writes: body.writes.map(w => {
        const write = w as Record<string, unknown>
        if (
          typeof write.collection === 'string' &&
          isShared(write.collection)
        ) {
          return write
        }
        return translateJson(write, 'out')
      }),
    }
  } else if (typeof body.collection === 'string' && isShared(body.collection)) {
    out = body
  } else {
    out = translateJson(body, 'out') as Record<string, unknown>
  }
  return writesTownCollection(out) ? dropValidation(out) : out
}

/** The XRPC method a URL calls, or null when it is not an XRPC URL. */
export function xrpcMethod(url: URL): string | null {
  const marker = '/xrpc/'
  const at = url.pathname.indexOf(marker)
  if (at === -1) return null
  return url.pathname.slice(at + marker.length) || null
}

function isJsonContentType(type: string | null | undefined): boolean {
  return !!type && /^application\/json\b/i.test(type.trim())
}

function decodeBody(body: unknown): string | null {
  if (typeof body === 'string') return body
  if (body instanceof Uint8Array) return new TextDecoder().decode(body)
  if (body instanceof ArrayBuffer) {
    return new TextDecoder().decode(new Uint8Array(body))
  }
  return null
}

/**
 * Rewrite an outgoing request for Delvetown. Non-XRPC requests, and request
 * bodies that are not JSON (blob uploads), pass through unchanged.
 */
export function translateRequest(
  input: RequestInfo | URL,
  init?: RequestInit,
): [RequestInfo | URL, RequestInit | undefined] {
  const href =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return [input, init]
  }
  const method = xrpcMethod(url)
  if (!method) return [input, init]

  const townMethod = translateNsid(method, 'out')
  if (townMethod !== method) {
    url.pathname = url.pathname.slice(0, -method.length) + townMethod
  }
  for (const [key, val] of Array.from(url.searchParams.entries())) {
    const next = val.startsWith('at://')
      ? translateAtUri(val, 'out')
      : key === 'collection' || key === 'nsid'
        ? translateNsid(val, 'out')
        : val
    if (next !== val) {
      // Keep repeated keys (`uris=...&uris=...`) in order.
      const all = url.searchParams
        .getAll(key)
        .map(v =>
          v.startsWith('at://')
            ? translateAtUri(v, 'out')
            : key === 'collection' || key === 'nsid'
              ? translateNsid(v, 'out')
              : v,
        )
      url.searchParams.delete(key)
      for (const v of all) url.searchParams.append(key, v)
    }
  }

  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined),
  )
  if (PREFERENCE_METHODS.has(townMethod)) {
    if (url.host === DELVE_PDS_HOST) {
      headers.delete('atproto-proxy')
    } else if (
      url.host !== DELVE_APPVIEW_HOST &&
      !headers.has('atproto-proxy')
    ) {
      headers.set('atproto-proxy', DELVE_APPVIEW_PROXY)
    }
  }

  let body = init?.body
  if (body != null && isJsonContentType(headers.get('content-type'))) {
    const text = decodeBody(body)
    if (text != null) {
      try {
        const parsed = JSON.parse(text) as Record<string, unknown>
        const translated = method.startsWith('com.atproto.repo.')
          ? translateRepoBody(method, parsed)
          : translateJson(parsed, 'out')
        body = JSON.stringify(translated)
      } catch {
        // Not JSON after all: send it as it came.
      }
    }
  }

  const nextInput =
    typeof input === 'string' || input instanceof URL
      ? url.href
      : new Request(url.href, input)
  return [nextInput, {...init, headers, body}]
}

/**
 * Rewrite a JSON response from Delvetown back into `app.bsky` names. Anything
 * that is not JSON (blobs, CAR files) passes through unchanged.
 */
export async function translateResponse(res: Response): Promise<Response> {
  if (!isJsonContentType(res.headers.get('content-type'))) return res
  const text = await res.text()
  let body = text
  if (text.includes(TOWN_NS)) {
    try {
      body = JSON.stringify(translateJson(JSON.parse(text), 'in'))
    } catch {
      body = text
    }
  }
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  headers.delete('content-encoding')
  const out = new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  })
  try {
    Object.defineProperty(out, 'url', {value: res.url})
  } catch {
    // Some fetch polyfills make `url` read-only; nothing reads it here.
  }
  return out
}

/** Whether a URL is an XRPC call this module should look at. */
export function isXrpcUrl(input: RequestInfo | URL): boolean {
  try {
    const href =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url
    return xrpcMethod(new URL(href)) !== null
  } catch {
    return false
  }
}
