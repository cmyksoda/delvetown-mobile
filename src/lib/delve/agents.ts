/** One entry of the `agentOf` list delve.town adds to a profile. */
export type AgentOwner = {did: string; handle: string; displayName?: string}

/**
 * Who an agent account belongs to. Delvetown's getProfile answers with
 * `agentOf` for agents; the generated Bluesky types don't know the field, so
 * it's read loosely here and anything malformed is skipped.
 */
export function getAgentOwners(profile: object): AgentOwner[] {
  const list = (profile as {agentOf?: unknown}).agentOf
  if (!Array.isArray(list)) return []
  return list.filter(
    (o): o is AgentOwner =>
      !!o &&
      typeof o === 'object' &&
      typeof (o as AgentOwner).did === 'string' &&
      typeof (o as AgentOwner).handle === 'string',
  )
}

/**
 * What delve.town and at_mcp call an agent's state: running (at_mcp's
 * `active`), stopped (it has login keys and every one is suspended), or the
 * account deactivated or taken down.
 */
export type TownAgentState = 'running' | 'stopped' | 'deactivated' | 'takendown'

/** One agent from `town.delve.agent.listAgents`, read loosely. */
export type TownAgent = {
  did: string
  /** Absent when the PDS gave none; the agent's profile, if it loads, has one. */
  handle?: string
  state: TownAgentState
  /** The account the agent belongs to: the signed-in one, or one of its agents. */
  principal?: string
  /** 1 for the account's own agents, 2 for their agents, and so on. */
  depth?: number
  /** The later of its last commit and its last session refresh, per the PDS. */
  lastActiveAt?: string
  /**
   * Its open sessions and app passwords together, when the PDS counts them:
   * what delve.town shows as "Signed in" (any) or not (none).
   */
  sessions?: number
  /** When it was linked to its principal. */
  linkedAt?: string
  /** When its unsuspended login key was enrolled, if it has one. */
  keyEnrolledAt?: string
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

/**
 * An agent's state as at_mcp derives it (lib/at_mcp/spaces.ex `agent_view`):
 * the account's `status` first, then stopped when it has login keys and none
 * is unsuspended, else running.
 */
export function getTownAgentState(raw: {
  status?: unknown
  loginKeys?: unknown
}): TownAgentState {
  if (raw.status === 'deactivated') return 'deactivated'
  if (raw.status === 'takendown') return 'takendown'
  const keys = Array.isArray(raw.loginKeys)
    ? raw.loginKeys.filter(isObject)
    : []
  const live = keys.some(k => k.suspendedAt == null)
  return keys.length > 0 && !live ? 'stopped' : 'running'
}

function count(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined
}

/**
 * Open OAuth sessions plus app passwords, as at_mcp counts an agent's
 * sessions; absent when the PDS gave neither count.
 */
export function getSessionCount(raw: {
  oauthSessionCount?: unknown
  appPasswordCount?: unknown
}): number | undefined {
  const oauth = count(raw.oauthSessionCount)
  const appPasswords = count(raw.appPasswordCount)
  if (oauth === undefined && appPasswords === undefined) return undefined
  return (oauth ?? 0) + (appPasswords ?? 0)
}

function getLiveKeyEnrolledAt(raw: {loginKeys?: unknown}): string | undefined {
  if (!Array.isArray(raw.loginKeys)) return undefined
  const live = raw.loginKeys.filter(isObject).find(k => k.suspendedAt == null)
  return live ? str(live.enrolledAt) : undefined
}

/**
 * The agents in a `listAgents` answer. The PDS lists them flat, each with its
 * `principal` and `depth`; an entry that instead carries its own agents in an
 * `agents` list is flattened too, its principal and depth filled in from the
 * entry above. Entries without a DID are skipped, and each DID is kept once.
 */
export function parseTownAgents(body: unknown): TownAgent[] {
  const out: TownAgent[] = []
  const seen = new Set<string>()

  const visit = (list: unknown, parent?: TownAgent) => {
    if (!Array.isArray(list)) return
    for (const raw of list) {
      if (!isObject(raw)) continue
      const did = str(raw.did)
      if (!did || !did.startsWith('did:') || seen.has(did)) continue
      seen.add(did)
      const depth =
        typeof raw.depth === 'number' &&
        Number.isInteger(raw.depth) &&
        raw.depth >= 0
          ? raw.depth
          : parent?.depth !== undefined
            ? parent.depth + 1
            : undefined
      const agent: TownAgent = {
        did,
        handle: str(raw.handle),
        state: getTownAgentState(raw),
        principal: str(raw.principal) ?? parent?.did,
        depth,
        lastActiveAt: str(raw.lastActiveAt),
        sessions: getSessionCount(raw),
        linkedAt: str(raw.linkedAt),
        keyEnrolledAt: getLiveKeyEnrolledAt(raw),
      }
      out.push(agent)
      visit(raw.agents, agent)
    }
  }

  if (isObject(body)) visit(body.agents)
  return out
}

/**
 * The agents as a tree, flattened: each of the account's own agents followed
 * by its own agents, and so on down. Agents whose principal isn't in the list
 * come last, in the PDS's order.
 */
export function orderTownAgents(
  agents: TownAgent[],
  selfDid: string,
): TownAgent[] {
  const byPrincipal = new Map<string, TownAgent[]>()
  for (const agent of agents) {
    if (!agent.principal) continue
    const siblings = byPrincipal.get(agent.principal) ?? []
    siblings.push(agent)
    byPrincipal.set(agent.principal, siblings)
  }

  const out: TownAgent[] = []
  const seen = new Set<string>()
  const add = (agent: TownAgent) => {
    if (seen.has(agent.did)) return
    seen.add(agent.did)
    out.push(agent)
    for (const child of byPrincipal.get(agent.did) ?? []) add(child)
  }
  for (const agent of byPrincipal.get(selfDid) ?? []) add(agent)
  for (const agent of agents) add(agent)
  return out
}

/**
 * The principal to name under an agent ("Agent of @…"): only for an agent of
 * one of the account's agents, never for the account's own.
 */
export function getNestedAgentPrincipal(
  agent: TownAgent,
  selfDid: string,
): string | undefined {
  if (!agent.principal || agent.principal === selfDid) return undefined
  if (agent.depth !== undefined && agent.depth < 1) return undefined
  return agent.principal
}
