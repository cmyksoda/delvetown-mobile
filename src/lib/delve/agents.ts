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
