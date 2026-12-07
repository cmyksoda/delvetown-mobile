import {
  formatInviteUseDate,
  isInviteCodeUsable,
  sortInviteCodes,
  type TownInviteCode,
} from '#/lib/delve/invitations'

// noon on 6 December 2026 in the test machine's own time zone
const use = {
  usedBy: 'did:plc:someone',
  usedAt: new Date(2026, 11, 6, 12).toISOString(),
}

const code = (over: Partial<TownInviteCode>): TownInviteCode => ({
  code: 'town-test',
  available: 1,
  disabled: false,
  uses: [],
  ...over,
})

describe('Town invite codes', () => {
  it('counts a code as usable only while it has uses left and is on', () => {
    expect(isInviteCodeUsable(code({}))).toBe(true)
    expect(isInviteCodeUsable(code({available: 0}))).toBe(false)
    expect(isInviteCodeUsable(code({disabled: true}))).toBe(false)
  })

  it('counts `available` as all the uses a code allows, not uses left', () => {
    expect(isInviteCodeUsable(code({available: 1, uses: [use]}))).toBe(false)
    expect(isInviteCodeUsable(code({available: 2, uses: [use]}))).toBe(true)
  })

  it('puts usable codes first and keeps the order otherwise', () => {
    const used = code({code: 'a', available: 1, uses: [use]})
    const open = code({code: 'b'})
    const off = code({code: 'c', disabled: true})
    const open2 = code({code: 'd', available: 3, uses: [use]})
    expect(sortInviteCodes([used, open, off, open2]).map(c => c.code)).toEqual([
      'b',
      'd',
      'a',
      'c',
    ])
  })

  it('writes the date a code was used as M/D/YYYY', () => {
    expect(formatInviteUseDate(use.usedAt)).toBe('12/6/2026')
    expect(formatInviteUseDate('not a date')).toBeUndefined()
  })
})
