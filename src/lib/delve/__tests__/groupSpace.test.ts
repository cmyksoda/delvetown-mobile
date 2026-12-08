import {describe, expect, it} from '@jest/globals'

import {
  parseActorInvites,
  parseGroupDetail,
  parseGroupMembers,
  parseGroupNotificationPrefs,
  parseSpaceRecords,
  spaceRecordKey,
  toGroupLike,
  toGroupPost,
} from '../groupSpace'

const GROUP = 'did:plc:group'
const FEED = `at:space/${GROUP}/town.delve.space.feed/general`

describe('parseGroupDetail', () => {
  it('reads the group, your standing in it and its discussion feed', () => {
    expect(
      parseGroupDetail({
        group: {
          did: GROUP,
          handle: 'test.groups.delve.town',
          displayName: 'test',
          joinPolicy: 'invite',
          memberCount: 1,
          rules: [{rkey: 'r1', title: 'Be kind', text: 'Please.'}, {}],
          viewer: {
            member: true,
            roles: [{role: 'admin'}],
            actions: ['invite', 'group.configure', 7],
          },
        },
        roles: [{key: 'admin', name: 'Admin'}, {name: 'no key'}],
        spaces: [
          {uri: `at:space/${GROUP}/town.delve.space.members/self`},
          {
            uri: `at:space/${GROUP}/town.delve.space.feed/other`,
            spaceType: 'town.delve.space.feed',
          },
          {uri: FEED, spaceType: 'town.delve.space.feed'},
          {
            uri: 'at:space/did:plc:someoneelse/town.delve.space.feed/general',
            spaceType: 'town.delve.space.feed',
          },
        ],
      }),
    ).toEqual({
      did: GROUP,
      handle: 'test.groups.delve.town',
      displayName: 'test',
      description: undefined,
      website: undefined,
      avatarCid: undefined,
      joinPolicy: 'invite',
      memberCount: 1,
      rules: [{rkey: 'r1', title: 'Be kind', text: 'Please.'}],
      roles: [{key: 'admin', name: 'Admin'}],
      viewer: {
        member: true,
        roles: ['admin'],
        actions: ['invite', 'group.configure'],
      },
      feedSpace: FEED,
      deactivated: false,
    })
  })

  it('leaves out what the viewer may not read', () => {
    const detail = parseGroupDetail({group: {did: GROUP}})
    expect(detail?.memberCount).toBeUndefined()
    expect(detail?.rules).toBeUndefined()
    expect(detail?.feedSpace).toBeUndefined()
    expect(detail?.viewer).toEqual({member: false, roles: [], actions: []})
  })

  it('gives nothing for an answer without a group', () => {
    expect(parseGroupDetail(undefined)).toBeUndefined()
    expect(parseGroupDetail({group: {did: 'not-a-did'}})).toBeUndefined()
  })
})

describe('parseGroupMembers', () => {
  it('reads each member once, with their role keys, and the cursor', () => {
    expect(
      parseGroupMembers({
        members: [
          {
            actor: {did: 'did:plc:a', handle: 'a.delve.town'},
            roles: [{role: 'admin'}],
          },
          {actor: {did: 'did:plc:a'}, roles: []},
          {actor: {did: 'did:plc:b'}},
          {roles: [{role: 'admin'}]},
        ],
        cursor: 'next',
      }),
    ).toEqual({
      members: [
        {did: 'did:plc:a', handle: 'a.delve.town', roles: ['admin']},
        {did: 'did:plc:b', handle: undefined, roles: []},
      ],
      cursor: 'next',
    })
  })
})

function record(value: Record<string, unknown>, rkey = '1') {
  return {
    uri: `${FEED}/did:plc:a/town.delve.feed.post/${rkey}`,
    cid: `cid${rkey}`,
    repo: 'did:plc:a',
    value,
    indexedAt: '2026-12-08T17:00:00.000Z',
  }
}

describe('toGroupPost', () => {
  it('reads a post with its reply refs, facets and pictures', () => {
    const root = {uri: `${FEED}/did:plc:b/town.delve.feed.post/0`, cid: 'c0'}
    expect(
      toGroupPost(
        record({
          $type: 'app.bsky.feed.post',
          text: 'hi @b',
          createdAt: '2026-12-08T16:59:00.000Z',
          facets: [{index: {byteStart: 3, byteEnd: 5}, features: []}],
          reply: {root, parent: root},
          embed: {
            $type: 'app.bsky.embed.recordWithMedia',
            media: {
              $type: 'app.bsky.embed.images',
              images: [
                {
                  alt: 'a cat',
                  image: {ref: {$link: 'bafyimg'}, mimeType: 'image/jpeg'},
                },
                {alt: 'no blob'},
              ],
            },
          },
        }),
      ),
    ).toEqual({
      uri: `${FEED}/did:plc:a/town.delve.feed.post/1`,
      cid: 'cid1',
      author: 'did:plc:a',
      text: 'hi @b',
      facets: [{index: {byteStart: 3, byteEnd: 5}, features: []}],
      langs: [],
      createdAt: '2026-12-08T16:59:00.000Z',
      reply: {root, parent: root},
      images: [{cid: 'bafyimg', alt: 'a cat', mimeType: 'image/jpeg'}],
    })
  })

  it('falls back to when the host indexed it for a bad date', () => {
    expect(
      toGroupPost(record({$type: 'town.delve.feed.post', text: 'x'}))
        ?.createdAt,
    ).toBe('2026-12-08T17:00:00.000Z')
  })

  it('skips records that are not posts', () => {
    expect(toGroupPost(record({$type: 'town.delve.feed.like'}))).toBe(undefined)
    expect(toGroupPost(record({text: 5}))).toBe(undefined)
  })
})

describe('toGroupLike', () => {
  it('reads what a like is for', () => {
    expect(
      toGroupLike(record({subject: {uri: 'at:space/x', cid: 'c'}})),
    ).toEqual({
      uri: `${FEED}/did:plc:a/town.delve.feed.post/1`,
      author: 'did:plc:a',
      subject: 'at:space/x',
    })
    expect(toGroupLike(record({}))).toBeUndefined()
  })

  it('reads a group repost the same way, since it points at a post alike', () => {
    expect(
      toGroupLike(
        record({
          $type: 'town.delve.feed.repost',
          subject: {uri: 'at:space/y', cid: 'c'},
          createdAt: '2026-12-08T19:00:00.000Z',
        }),
      )?.subject,
    ).toBe('at:space/y')
  })
})

describe('parseSpaceRecords', () => {
  it('keeps whole records and takes the index time', () => {
    expect(
      parseSpaceRecords({
        records: [
          {
            uri: 'u',
            cid: 'c',
            repo: 'did:plc:a',
            value: {text: 'x'},
            createdAt: 't',
          },
          {uri: 'u2', cid: 'c2', value: {}},
        ],
        cursor: 'next',
      }),
    ).toEqual({
      records: [
        {
          uri: 'u',
          cid: 'c',
          repo: 'did:plc:a',
          value: {text: 'x'},
          indexedAt: 't',
        },
      ],
      cursor: 'next',
    })
  })
})

describe('spaceRecordKey', () => {
  it('takes the record key off a space record URI', () => {
    expect(spaceRecordKey(`${FEED}/did:plc:a/town.delve.feed.like/3abc`)).toBe(
      '3abc',
    )
    expect(spaceRecordKey(FEED)).toBeUndefined()
  })
})

describe('parseActorInvites', () => {
  it('reads each group invite once', () => {
    expect(
      parseActorInvites({
        invites: [
          {
            group: {did: GROUP, handle: 'test.groups.delve.town'},
            message: 'come in',
            createdAt: 't',
          },
          {group: {did: GROUP}},
          {group: {did: 'nope'}},
        ],
      }),
    ).toEqual([
      {
        group: {
          did: GROUP,
          handle: 'test.groups.delve.town',
          displayName: undefined,
        },
        message: 'come in',
        createdAt: 't',
      },
    ])
    expect(parseActorInvites(null)).toEqual([])
  })
})

describe('parseGroupNotificationPrefs', () => {
  it('keeps known levels only', () => {
    expect(
      parseGroupNotificationPrefs({
        settings: [
          {group: GROUP, level: 'all'},
          {group: 'did:plc:x', level: 'loud'},
          {level: 'none'},
        ],
      }),
    ).toEqual({[GROUP]: 'all'})
  })
})
