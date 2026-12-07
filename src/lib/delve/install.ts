/**
 * Puts the Delvetown fetch wrapper in front of `globalThis.fetch`, so every
 * XRPC call the app makes (signed in, logged out, or pre-auth) speaks
 * Delvetown's `town.delve` names on the wire and `app.bsky` names inside the
 * app. Imported once from the entry points, before anything captures `fetch`
 * (`networkAwareFetch` keeps the reference it finds at module load).
 */
import {createDelveFetch} from './fetch'

const INSTALLED = Symbol.for('delvetown.fetch-translator')

type PatchedFetch = typeof fetch & {[INSTALLED]?: true}

const original = globalThis.fetch as PatchedFetch

if (typeof original === 'function' && !original[INSTALLED]) {
  const delveFetch: PatchedFetch = createDelveFetch(original.bind(globalThis))
  delveFetch[INSTALLED] = true
  globalThis.fetch = delveFetch
}
