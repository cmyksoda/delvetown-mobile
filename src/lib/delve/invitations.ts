import {type Client, l} from '@atproto/lex'

import {DELVE_APPVIEW_DID} from './config'

/**
 * `town.delve.invitation.getCodes`: the signed-in account's Town invite
 * codes, from Delvetown's AppView. Asked for as delve.town's own Invite codes
 * page asks: with used codes included, and with any codes the account is due
 * made ready (`createAvailable`).
 */
const getCodes = l.query(
  'town.delve.invitation.getCodes',
  l.params({
    includeUsed: l.optional(l.boolean()),
    createAvailable: l.optional(l.boolean()),
  }),
  l.jsonPayload({
    codes: l.array(
      l.object({
        code: l.string(),
        available: l.optional(l.integer()),
        disabled: l.optional(l.boolean()),
        createdAt: l.optional(l.string()),
        uses: l.optional(
          l.array(
            l.object({
              usedBy: l.string(),
              usedAt: l.optional(l.string()),
            }),
          ),
        ),
      }),
    ),
  }),
)

export type TownInviteCode = {
  code: string
  /**
   * Uses the code allows in all, as in `com.atproto.server.defs#inviteCode`;
   * uses left is this minus `uses.length`.
   */
  available: number
  disabled: boolean
  createdAt?: string
  uses: {usedBy: string; usedAt?: string}[]
}

export async function getTownInviteCodes(
  client: Client,
): Promise<TownInviteCode[]> {
  const res = await client.call(
    getCodes,
    {includeUsed: true, createAvailable: true},
    {service: `${DELVE_APPVIEW_DID}#bsky_appview`},
  )
  return res.codes.map(c => ({
    code: c.code,
    available: c.available ?? 0,
    disabled: c.disabled ?? false,
    createdAt: c.createdAt,
    uses: c.uses ?? [],
  }))
}

/** Usable codes first and used ones last, as on delve.town. */
export function sortInviteCodes(codes: TownInviteCode[]): TownInviteCode[] {
  return [...codes].sort((x, y) => {
    const xOpen = isInviteCodeUsable(x) ? 0 : 1
    const yOpen = isInviteCodeUsable(y) ? 0 : 1
    return xOpen - yOpen
  })
}

export function isInviteCodeUsable(code: TownInviteCode): boolean {
  return !code.disabled && code.available > code.uses.length
}

/** "12/6/2026": the numeric US date delve.town writes under a used code. */
export function formatInviteUseDate(iso: string): string | undefined {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return undefined
  return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`
}
