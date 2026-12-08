import {type Client} from '@atproto/lex'

import {com} from '#/lexicons'
import {DELVE_GROUP_HOST_AUD, DELVE_GROUP_HOST_URL} from './config'

/**
 * `org.atgrp.internal.getActorGroups`: the groups an account is in on
 * Delvetown's group host. A GET with the member's own service auth (`aud`
 * the host's `#atgrp` service, `lxm` this method), as at_mcp lists "your
 * groups" (lib/at_mcp/spaces.ex `our_member_groups`). Reading a group's feed
 * takes a Spaces sign-in, which this app doesn't hold, so only the list is
 * read here.
 */
export const GET_ACTOR_GROUPS_NSID = 'org.atgrp.internal.getActorGroups'

/** One group from the host's list, read loosely. */
export type TownGroup = {
  did: string
  handle?: string
  displayName?: string
  description?: string
  avatar?: string
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

/** One page of the host's answer: its groups (each DID once) and cursor. */
export function parseActorGroups(body: unknown): {
  groups: TownGroup[]
  cursor?: string
} {
  if (!isObject(body) || !Array.isArray(body.groups)) return {groups: []}
  const groups: TownGroup[] = []
  const seen = new Set<string>()
  for (const raw of body.groups) {
    if (!isObject(raw)) continue
    const did = str(raw.did)
    if (!did || !did.startsWith('did:') || seen.has(did)) continue
    seen.add(did)
    groups.push({
      did,
      handle: str(raw.handle),
      displayName: str(raw.displayName) ?? str(raw.name),
      description: str(raw.description),
      avatar: str(raw.avatar),
    })
  }
  return {groups, cursor: str(body.cursor)}
}

/** At most this many pages are read, so a host that loops can't hang it. */
const MAX_PAGES = 10

/**
 * Lists the groups `actorDid` is in. Mints service auth for each page with
 * the session; the PDS refuses that for an app password, so this throws for
 * such a sign-in, as the Agents list does.
 */
export async function listTownGroups(
  pdsClient: Client,
  actorDid: string,
): Promise<TownGroup[]> {
  const out: TownGroup[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const {token} = await pdsClient.call(com.atproto.server.getServiceAuth, {
      aud: DELVE_GROUP_HOST_AUD,
      lxm: GET_ACTOR_GROUPS_NSID,
    })
    const url = new URL(`/xrpc/${GET_ACTOR_GROUPS_NSID}`, DELVE_GROUP_HOST_URL)
    url.searchParams.set('actor', actorDid)
    url.searchParams.set('limit', '100')
    if (cursor) url.searchParams.set('cursor', cursor)
    const res = await fetch(url.toString(), {
      headers: {authorization: `Bearer ${token}`},
    })
    if (!res.ok) {
      throw new Error(`The group host answered ${res.status}`)
    }
    const parsed = parseActorGroups(await res.json())
    for (const group of parsed.groups) {
      if (seen.has(group.did)) continue
      seen.add(group.did)
      out.push(group)
    }
    if (!parsed.cursor || parsed.cursor === cursor) break
    if (parsed.groups.length === 0) break
    cursor = parsed.cursor
  }
  return out
}
