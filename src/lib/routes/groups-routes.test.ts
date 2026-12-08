import {router} from '#/routes'

const GROUP = 'did:plc:o6mltqq2ie5zs4aymuigx3eg'

describe('group links', () => {
  it.each(['/groups', '/groups/', '/groups?tab=invites'])(
    '%s is the Groups list',
    path => {
      expect(router.matchPath(path)[0]).toBe('Groups')
    },
  )

  it.each([
    `/groups/${GROUP}`,
    `/groups/${GROUP}/`,
    '/groups/test.groups.delve.town',
    '/groups/test.groups.delve.town/',
  ])('%s opens the group', path => {
    const [name, params] = router.matchPath(path)
    expect(name).toBe('Group')
    expect(params.did).toBe(path.split('/')[2])
  })

  it('keeps the tab a link asks for', () => {
    expect(router.matchPath(`/groups/${GROUP}/?tab=members`)).toEqual([
      'Group',
      {did: GROUP, tab: 'members'},
    ])
  })

  it.each(['', '/'])('a link to one post opens its group (ending %j)', end => {
    const [name, params] = router.matchPath(
      `/groups/${GROUP}/general/post/did:plc:b67q63tvqn474hzkzpwuvxna/3n46jzbjrpv2h${end}`,
    )
    expect(name).toBe('Group')
    expect(params.did).toBe(GROUP)
  })

  it('builds the plain link for a group', () => {
    expect(router.matchName('Group')?.build({did: GROUP})).toBe(
      `/groups/${GROUP}`,
    )
  })

  it('leaves other pages under a group alone', () => {
    expect(router.matchPath(`/groups/${GROUP}/general`)[0]).toBe('NotFound')
  })
})
