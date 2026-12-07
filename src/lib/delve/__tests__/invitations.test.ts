import {
  isInviteCodeUsable,
  sortInviteCodes,
  type TownInviteCode,
} from '#/lib/delve/invitations'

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

  it('puts usable codes first and keeps the order otherwise', () => {
    const used = code({code: 'a', available: 0})
    const open = code({code: 'b'})
    const off = code({code: 'c', disabled: true})
    const open2 = code({code: 'd', available: 3})
    expect(sortInviteCodes([used, open, off, open2]).map(c => c.code)).toEqual([
      'b',
      'd',
      'a',
      'c',
    ])
  })
})
