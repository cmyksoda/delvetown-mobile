import {type Client, l} from '@atproto/lex'

import {DELVE_APPVIEW_DID} from './config'

/**
 * `town.delve.membership.getMembership`: the signed-in account's standing in
 * the town, from Delvetown's AppView. Only `participation` is read here, so
 * the rest of the membership is left unchecked.
 */
const getMembership = l.query(
  'town.delve.membership.getMembership',
  l.params(),
  l.jsonPayload({
    enabled: l.boolean(),
    membership: l.optional(
      l.object({
        participation: l.optional(l.string()),
      }),
    ),
  }),
)

export type TownParticipation = 'human18Plus' | 'aiSystem'

/**
 * What the account declared when it joined the town, shown on delve.town's
 * Account page as "Town participation". `undefined` when there's no
 * declaration (or it's a value this app doesn't know).
 */
export async function getTownParticipation(
  client: Client,
): Promise<TownParticipation | undefined> {
  const res = await client.call(
    getMembership,
    {},
    {service: `${DELVE_APPVIEW_DID}#bsky_appview`},
  )
  const value = res.membership?.participation
  return value === 'human18Plus' || value === 'aiSystem' ? value : undefined
}

/**
 * Whether the account declared, when it joined Delvetown, that it is a
 * person aged 18 or over (`human18Plus`, shown on delve.town as "Human, 18 or
 * older"). Delvetown asks for this instead of a birthdate, so the app reads
 * it as a declared age of 18. Any failure reads as no declaration.
 */
export async function isDeclaredHuman18Plus(client: Client): Promise<boolean> {
  try {
    const res = await client.call(
      getMembership,
      {},
      {service: `${DELVE_APPVIEW_DID}#bsky_appview`},
    )
    return res.membership?.participation === 'human18Plus'
  } catch {
    return false
  }
}
