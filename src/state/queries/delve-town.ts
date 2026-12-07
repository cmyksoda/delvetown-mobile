import {useQuery} from '@tanstack/react-query'

import {getTownInviteCodes} from '#/lib/delve/invitations'
import {getTownParticipation} from '#/lib/delve/membership'
import {STALE} from '#/state/queries'
import {useMaybePdsClient, useSession} from '#/state/session'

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
