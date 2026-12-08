import {type AtIdentifierString} from '@atproto/syntax'
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query'

import {orderTownAgents} from '#/lib/delve/agents'
import {listTownGroups} from '#/lib/delve/groups'
import {getTownInviteCodes} from '#/lib/delve/invitations'
import {listTownAgents, stopTownAgent} from '#/lib/delve/listAgents'
import {getTownParticipation} from '#/lib/delve/membership'
import {STALE} from '#/state/queries'
import {useAppviewClient, useMaybePdsClient, useSession} from '#/state/session'
import {app} from '#/lexicons'

const RQKEY_ROOT = 'delve-town'

export const participationQueryKey = (did: string) => [
  RQKEY_ROOT,
  'participation',
  did,
]
export const inviteCodesQueryKey = (did: string) => [
  RQKEY_ROOT,
  'invite-codes',
  did,
]
export const agentsQueryKey = (did: string) => [RQKEY_ROOT, 'agents', did]
export const groupsQueryKey = (did: string) => [RQKEY_ROOT, 'groups', did]
const agentLastPostQueryKey = (did: string) => [
  RQKEY_ROOT,
  'agent-last-post',
  did,
]
const agentProfilesQueryKey = (dids: string[]) => [
  RQKEY_ROOT,
  'agent-profiles',
  dids,
]

/** The signed-in account's Town participation, as on delve.town's Account page. */
export function useTownParticipationQuery() {
  const client = useMaybePdsClient()
  const {currentAccount} = useSession()
  return useQuery({
    enabled: !!client && !!currentAccount,
    staleTime: STALE.MINUTES.FIVE,
    queryKey: participationQueryKey(currentAccount?.did ?? ''),
    queryFn: async () => {
      if (!client) return null
      return (await getTownParticipation(client)) ?? null
    },
  })
}

/** The signed-in account's Town invite codes. */
export function useTownInviteCodesQuery() {
  const client = useMaybePdsClient()
  const {currentAccount} = useSession()
  return useQuery({
    enabled: !!client && !!currentAccount,
    staleTime: STALE.SECONDS.THIRTY,
    queryKey: inviteCodesQueryKey(currentAccount?.did ?? ''),
    queryFn: async () => {
      if (!client) return []
      return getTownInviteCodes(client)
    },
  })
}

/**
 * The signed-in account's agents, with their own agents, from its PDS
 * (`town.delve.agent.listAgents`), in tree order. Read-only. Fails for a
 * sign-in the PDS won't mint service auth for, such as an app password.
 */
export function useTownAgentsQuery() {
  const client = useMaybePdsClient()
  const {currentAccount} = useSession()
  const pdsUrl = currentAccount?.pdsUrl ?? currentAccount?.service
  return useQuery({
    enabled: !!client && !!currentAccount && !!pdsUrl,
    staleTime: STALE.SECONDS.THIRTY,
    queryKey: agentsQueryKey(currentAccount?.did ?? ''),
    queryFn: async () => {
      if (!client || !currentAccount || !pdsUrl) return []
      const agents = await listTownAgents(client, pdsUrl)
      return orderTownAgents(agents, currentAccount.did)
    },
  })
}

/**
 * Profiles for the agents on the Agents screen (and the groups on the Groups
 * screen, for their avatars), by DID, 25 to a getProfiles call. A deactivated or taken-down agent has none; a call that fails leaves
 * its accounts out, and the screen falls back to their handles.
 */
export function useTownAgentProfilesQuery(dids: string[]) {
  const client = useAppviewClient()
  return useQuery({
    enabled: dids.length > 0,
    staleTime: STALE.MINUTES.FIVE,
    queryKey: agentProfilesQueryKey(dids),
    queryFn: async () => {
      const chunks: string[][] = []
      for (let i = 0; i < dids.length; i += 25) {
        chunks.push(dids.slice(i, i + 25))
      }
      const results = await Promise.allSettled(
        chunks.map(actors =>
          client.call(app.bsky.actor.getProfiles, {
            actors: actors as AtIdentifierString[],
          }),
        ),
      )
      return results.flatMap(r =>
        r.status === 'fulfilled' ? r.value.profiles : [],
      )
    },
  })
}

/**
 * When an agent last posted, for "Last post 1d ago" on its card: the newest
 * post of its own in its feed (reposts skipped), or null when it has none.
 */
export function useTownAgentLastPostQuery(did: string, enabled = true) {
  const client = useAppviewClient()
  return useQuery({
    enabled: enabled && !!did,
    staleTime: STALE.MINUTES.ONE,
    queryKey: agentLastPostQueryKey(did),
    queryFn: async () => {
      const res = await client.call(app.bsky.feed.getAuthorFeed, {
        actor: did as AtIdentifierString,
        limit: 10,
        filter: 'posts_with_replies',
      })
      const own = res.feed.find(
        item => !item.reason && item.post.author.did === did,
      )
      return own ? own.post.indexedAt : null
    },
  })
}

/**
 * Stops one of the account's agents, as delve.town's Stop does, then lists
 * the agents again so the card shows it stopped.
 */
export function useStopTownAgentMutation() {
  const client = useMaybePdsClient()
  const {currentAccount} = useSession()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (agentDid: string) => {
      const pdsUrl = currentAccount?.pdsUrl ?? currentAccount?.service
      if (!client || !currentAccount || !pdsUrl) {
        throw new Error('Not signed in')
      }
      await stopTownAgent(client, pdsUrl, agentDid)
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: agentsQueryKey(currentAccount?.did ?? ''),
      })
    },
  })
}

/**
 * The groups the signed-in account is in, from Delvetown's group host.
 * Read-only. Fails for a sign-in the PDS won't mint service auth for, such
 * as an app password.
 */
export function useTownGroupsQuery() {
  const client = useMaybePdsClient()
  const {currentAccount} = useSession()
  return useQuery({
    enabled: !!client && !!currentAccount,
    staleTime: STALE.SECONDS.THIRTY,
    queryKey: groupsQueryKey(currentAccount?.did ?? ''),
    queryFn: async () => {
      if (!client || !currentAccount) return []
      return listTownGroups(client, currentAccount.did)
    },
  })
}
