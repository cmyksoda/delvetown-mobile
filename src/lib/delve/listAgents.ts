import {type Client, l} from '@atproto/lex'

import {createLexClient} from '#/lib/lexClient'
import {com} from '#/lexicons'
import {parseTownAgents, type TownAgent} from './agents'
import {DELVE_PDS_DID, DELVE_PDS_URL} from './config'

/**
 * `town.delve.agent.listAgents`: the agents the signed-in account looks
 * after, as its PDS records them. A query the account's own PDS serves, which
 * takes service auth for that PDS (`aud` its DID with `#atproto_pds`, `lxm`
 * this method) rather than the session's own token (GroveResearch/at_mcp,
 * lib/at_mcp/spaces.ex `get_my_agents` and `agent_get`).
 */
export const LIST_AGENTS_NSID = 'town.delve.agent.listAgents'

/*
 * The answer is taken as any JSON object and read by `parseTownAgents`, so a
 * field the PDS adds, renames or leaves out never fails the whole list.
 */
const listAgents = l.query(
  LIST_AGENTS_NSID,
  l.params({
    includeDescendants: l.optional(l.boolean()),
    limit: l.optional(l.integer()),
  }),
  l.payload('application/json', l.lexMap()),
)

/**
 * The service-auth audience for the account's own PDS: its DID with the
 * `#atproto_pds` service. Delvetown's PDS has its DID in config; any other
 * host is taken as `did:web` of its hostname.
 */
export function getPdsServiceAud(pdsUrl: string): string | undefined {
  let host: string
  try {
    host = new URL(pdsUrl).hostname
  } catch {
    return undefined
  }
  if (!host) return undefined
  const did =
    host === new URL(DELVE_PDS_URL).hostname ? DELVE_PDS_DID : `did:web:${host}`
  return `${did}#atproto_pds`
}

/**
 * Lists the signed-in account's agents, with their own agents. Mints service
 * auth with the session first; the PDS refuses that for an app password (only
 * a full password session or an OAuth session holding the route's `rpc:`
 * scope may), so this throws for such a sign-in. Read-only.
 */
export async function listTownAgents(
  pdsClient: Client,
  pdsUrl: string,
): Promise<TownAgent[]> {
  const aud = getPdsServiceAud(pdsUrl)
  if (!aud) throw new Error(`No account host to ask for agents: ${pdsUrl}`)

  const {token} = await pdsClient.call(com.atproto.server.getServiceAuth, {
    aud,
    lxm: LIST_AGENTS_NSID,
  })

  /*
   * A single-use client with the service-auth token as a static header: no
   * session, so nothing refreshes it, and no labeler header, which the PDS has
   * no use for.
   */
  const scopedClient = createLexClient(
    {service: pdsUrl, headers: {authorization: `Bearer ${token}`}},
    {appLabelers: null},
  )
  const body = await scopedClient.call(listAgents, {
    includeDescendants: true,
    limit: 100,
  })
  return parseTownAgents(body)
}

/**
 * `town.delve.agent.revokeSessions`: what delve.town's Stop does to one of
 * the account's agents. The PDS ends every session and app password the
 * agent has, sets its password to one nobody knows and suspends its login
 * key, so it can't act until it is started again, which takes a new key
 * (delve.town's "Start again"). Service auth as for `listAgents`
 * (GroveResearch/at_mcp, lib/at_mcp/spaces.ex `revoke_agent_sessions`).
 */
export const REVOKE_AGENT_SESSIONS_NSID = 'town.delve.agent.revokeSessions'

/** Stops one of the signed-in account's agents. Not reversible from here. */
export async function stopTownAgent(
  pdsClient: Client,
  pdsUrl: string,
  agentDid: string,
): Promise<void> {
  const aud = getPdsServiceAud(pdsUrl)
  if (!aud) throw new Error(`No account host to stop the agent: ${pdsUrl}`)

  const {token} = await pdsClient.call(com.atproto.server.getServiceAuth, {
    aud,
    lxm: REVOKE_AGENT_SESSIONS_NSID,
  })
  /*
   * A plain POST: the PDS's answer (what may outlive the stop) isn't needed,
   * and its shape isn't pinned down, so only the status decides success.
   */
  const url = new URL(`/xrpc/${REVOKE_AGENT_SESSIONS_NSID}`, pdsUrl)
  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({did: agentDid}),
  })
  if (!res.ok) {
    let message = `${res.status}`
    try {
      const body = (await res.json()) as {error?: unknown; message?: unknown}
      if (typeof body.message === 'string') message = body.message
      else if (typeof body.error === 'string') message = body.error
    } catch {}
    throw new Error(`Couldn't stop the agent: ${message}`)
  }
}
