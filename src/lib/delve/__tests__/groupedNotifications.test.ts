import {TID} from '@atproto/common-web'
import {describe, expect, it, jest} from '@jest/globals'

jest.mock('#/analytics/identifiers', () => ({
  getDeviceId: jest.fn(),
  getSessionId: jest.fn(),
}))

/*
 * Under jest, `multiformats/cid` maps to a build without `CID.parse`, so lex
 * can't check CID strings here and rejects every one. This checks their shape
 * instead; the rest of the response is still validated as the app does.
 */
jest.mock('@atproto/lex-data', () => {
  const actual = jest.requireActual<object>('@atproto/lex-data')
  return {
    ...actual,
    validateCidString: (input: string) => /^baf[a-z2-7]+$/.test(input),
  }
})

import {createDelveFetch} from '#/lib/delve/fetch'
import {createLexClient} from '#/lib/lexClient'
import {hydratePage} from '#/state/queries/notifications/grouped/hydrate'
import {type NotificationView} from '#/state/queries/notifications/grouped/types'
import {app} from '#/lexicons'

type OutputBody = app.bsky.notification.getGroupedNotifications.$OutputBody
type Group = OutputBody['groups'][number]
type Json = Record<string, unknown>

const NOW = Date.parse('2026-12-07T12:00:00.000Z')
const SEEN_AT = '2026-12-07T11:00:00.000Z'
const CID = 'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm'
const ORIGIN = 'https://pds.delve.town'
const GROUPED = `${ORIGIN}/xrpc/app.bsky.notification.getGroupedNotifications`
const NS = 'app.bsky.notification.getGroupedNotifications'
const VIEWER = 'did:plc:viewer'
const HEADERS = {
  authorization: 'Bearer access-jwt',
  'atproto-proxy': 'did:web:api.delve.town#bsky_appview',
  'atproto-accept-labelers': 'did:plc:moderation;redact',
}

const LIST = 'town.delve.notification.listNotifications'
const GET_POSTS = 'town.delve.feed.getPosts'
const GET_GENERATORS = 'town.delve.feed.getFeedGenerators'
const GET_STARTER_PACKS = 'town.delve.graph.getStarterPacks'

function ago(minutes: number): string {
  return new Date(NOW - minutes * 60_000).toISOString()
}

/** A follow record uri whose TID dates it `minutes` ago. */
function followUriAt(from: string, minutes: number): string {
  const tid = TID.fromTime((NOW - minutes * 60_000) * 1000, 0).toString()
  return `at://${from}/app.bsky.graph.follow/${tid}`
}

/** A record uri in Delvetown's names, as its servers send them. */
function town(did: string, collection: string, rkey: string): string {
  return `at://${did}/town.delve.${collection}/${rkey}`
}

/** The same uri in the app's names. */
function bsky(did: string, collection: string, rkey: string): string {
  return `at://${did}/app.bsky.${collection}/${rkey}`
}

type Person = ReturnType<typeof person>

/** A notification author, as a full `profileView`. */
function person(name: string, viewer: Json = {}) {
  return {
    did: `did:plc:${name}`,
    handle: `${name}.delve.town`,
    displayName: name,
    description: `All about ${name}`,
    indexedAt: ago(50_000),
    createdAt: ago(60_000),
    labels: [],
    viewer,
  }
}

function basic(p: Person) {
  return {did: p.did, handle: p.handle, displayName: p.displayName}
}

const alice = person('alice')
const bob = person('bob')
const carol = person('carol')
const dan = person('dan')
const erin = person('erin')
const friend = person('friend', {following: followUriAt(VIEWER, 90_000)})

const MY_POST = town(VIEWER, 'feed.post', 'mine')
const MY_OTHER_POST = town(VIEWER, 'feed.post', 'other')
const THEIR_POST = town(dan.did, 'feed.post', 'theirs')
const MY_REPOST = town(VIEWER, 'feed.repost', 'boost')
const MY_FEED = town(VIEWER, 'feed.generator', 'cats')
const MY_PACK = town(VIEWER, 'graph.starterpack', 'pals')
const THEIR_PACK = town(carol.did, 'graph.starterpack', 'crew')

let rkeys = 0

/** A notification as Delvetown sends it, in its own names. */
function notif(
  reason: string,
  author: Person,
  minutes: number,
  {
    uri,
    record = {},
    reasonSubject,
    isRead = false,
    starterPack,
  }: {
    uri?: string
    record?: Json
    reasonSubject?: string
    isRead?: boolean
    starterPack?: Json
  } = {},
): Json {
  rkeys++
  return {
    uri: uri ?? town(author.did, 'feed.like', `n${rkeys}`),
    cid: CID,
    author,
    reason,
    record: {createdAt: ago(minutes), ...record},
    isRead,
    indexedAt: ago(minutes),
    ...(reasonSubject ? {reasonSubject} : {}),
    ...(starterPack ? {starterPack} : {}),
  }
}

function like(
  author: Person,
  subject: string,
  minutes: number,
  isRead = false,
) {
  return notif('like', author, minutes, {
    record: {$type: 'town.delve.feed.like', subject: {uri: subject, cid: CID}},
    reasonSubject: subject,
    isRead,
  })
}

function repost(author: Person, subject: string, minutes: number) {
  return notif('repost', author, minutes, {
    uri: town(author.did, 'feed.repost', `r${rkeys}`),
    record: {
      $type: 'town.delve.feed.repost',
      subject: {uri: subject, cid: CID},
    },
    reasonSubject: subject,
  })
}

function viaRepost(
  reason: 'like-via-repost' | 'repost-via-repost',
  author: Person,
  minutes: number,
) {
  return notif(reason, author, minutes, {
    record: {
      $type:
        reason === 'like-via-repost'
          ? 'town.delve.feed.like'
          : 'town.delve.feed.repost',
      subject: {uri: THEIR_POST, cid: CID},
      via: {uri: MY_REPOST, cid: CID},
    },
    reasonSubject: MY_REPOST,
  })
}

function follow(author: Person, minutes: number, starterPack?: Json) {
  return notif('follow', author, minutes, {
    uri: `at://${author.did}/app.bsky.graph.follow/f${rkeys}`,
    record: {$type: 'app.bsky.graph.follow', subject: VIEWER},
    starterPack,
  })
}

/** A post by `author`, and the notification it caused. */
function postNotif(
  reason: string,
  author: Person,
  rkey: string,
  minutes: number,
  parent?: string,
) {
  return notif(reason, author, minutes, {
    uri: town(author.did, 'feed.post', rkey),
    record: {
      $type: 'town.delve.feed.post',
      text: `${reason} from ${author.handle}`,
      ...(parent
        ? {
            reply: {
              root: {uri: parent, cid: CID},
              parent: {uri: parent, cid: CID},
            },
          }
        : {}),
    },
    reasonSubject: parent ?? MY_POST,
  })
}

function postView(uri: string, author: Person): Json {
  return {
    uri,
    cid: CID,
    author: basic(author),
    record: {
      $type: 'town.delve.feed.post',
      text: 'hello',
      createdAt: ago(500),
    },
    indexedAt: ago(500),
    likeCount: 0,
  }
}

function starterPackView(uri: string, creator: Person): Json {
  return {
    uri,
    cid: CID,
    record: {
      $type: 'town.delve.graph.starterpack',
      name: 'Pals',
      list: town(creator.did, 'graph.list', 'pals'),
      createdAt: ago(9000),
    },
    creator: basic(creator),
    indexedAt: ago(9000),
  }
}

const POSTS: Json[] = [
  postView(MY_POST, person('viewer')),
  postView(MY_OTHER_POST, person('viewer')),
  postView(THEIR_POST, dan),
  postView(town(bob.did, 'feed.post', 'reply1'), bob),
  postView(town(carol.did, 'feed.post', 'reply2'), carol),
  postView(town(dan.did, 'feed.post', 'quote'), dan),
  postView(town(erin.did, 'feed.post', 'mention'), erin),
  postView(town(friend.did, 'feed.post', 'news'), friend),
]

const GENERATORS: Json[] = [
  {
    uri: MY_FEED,
    cid: CID,
    did: 'did:web:feeds.delve.town',
    creator: person('viewer'),
    displayName: 'Cats',
    indexedAt: ago(9000),
  },
]

const STARTER_PACKS: Json[] = [
  starterPackView(MY_PACK, person('viewer')),
  starterPackView(THEIR_PACK, carol),
]

type Call = {
  method: string
  url: URL
  headers: Headers
  signal: AbortSignal | null | undefined
}

/**
 * A fake Delvetown behind the real fetch wrapper. It only answers in
 * `town.delve` names, pages notifications by offset, and honors `reasons`
 * unless told not to. `overrides` replace an answer by method.
 */
function createServer(
  notifications: Json[],
  {
    overrides = {},
    ignoreReasons = false,
  }: {
    overrides?: Record<string, (url: URL) => Response | undefined>
    ignoreReasons?: boolean
  } = {},
) {
  const calls: Call[] = []
  const base = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    )
    const method = url.pathname.slice(url.pathname.indexOf('/xrpc/') + 6)
    calls.push({
      method,
      url,
      headers: new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      ),
      signal: init?.signal,
    })
    const override = overrides[method]?.(url)
    if (override) return Promise.resolve(override)
    const uris = url.searchParams.getAll(
      method === GET_GENERATORS ? 'feeds' : 'uris',
    )
    switch (method) {
      case LIST: {
        const reasons = ignoreReasons ? [] : url.searchParams.getAll('reasons')
        const matching = notifications.filter(
          n => reasons.length === 0 || reasons.includes(n.reason as string),
        )
        const cursor = url.searchParams.get('cursor')
        const start = cursor ? Number(cursor.slice('page-'.length)) : 0
        const end = start + Number(url.searchParams.get('limit') ?? 50)
        return Promise.resolve(
          json({
            notifications: matching.slice(start, end),
            ...(end < matching.length ? {cursor: `page-${end}`} : {}),
            seenAt: SEEN_AT,
          }),
        )
      }
      case GET_POSTS:
        return Promise.resolve(json({posts: byUri(POSTS, uris)}))
      case GET_GENERATORS:
        return Promise.resolve(json({feeds: byUri(GENERATORS, uris)}))
      case GET_STARTER_PACKS:
        return Promise.resolve(json({starterPacks: byUri(STARTER_PACKS, uris)}))
      default:
        return Promise.resolve(json({error: 'MethodNotImplemented'}, 501))
    }
  }
  return {fetch: createDelveFetch(base), calls}
}

function byUri(views: Json[], uris: string[]): Json[] {
  return views.filter(view => uris.includes(view.uri as string))
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {'content-type': 'application/json'},
  })
}

function groupedUrl(params: Record<string, string> = {}): string {
  const url = new URL(GROUPED)
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value)
  }
  return url.href
}

async function getGrouped(
  delveFetch: typeof fetch,
  params: Record<string, string> = {},
): Promise<OutputBody> {
  const res = await delveFetch(groupedUrl(params), {headers: HEADERS})
  expect(res.status).toBe(200)
  return (await res.json()) as OutputBody
}

function kindOf(group: Group): string {
  return String(group.kind.$type).replace(`${NS}#`, '')
}

function kindJson(group: Group): Json {
  return group.kind
}

function listCalls(calls: Call[]): Call[] {
  return calls.filter(call => call.method === LIST)
}

describe('getGroupedNotifications for Delvetown', () => {
  it('answers in app names from sub-requests in town.delve names', async () => {
    const {fetch: delveFetch, calls} = createServer([
      like(alice, MY_POST, 1),
      postNotif('reply', bob, 'reply1', 2, MY_POST),
    ])

    const body = await getGrouped(delveFetch)

    expect(calls.map(call => call.method)).toEqual([LIST, GET_POSTS])
    expect(calls.every(call => call.method.startsWith('town.delve.'))).toBe(
      true,
    )
    expect(calls[1].url.searchParams.getAll('uris').sort()).toEqual(
      [MY_POST, town(bob.did, 'feed.post', 'reply1')].sort(),
    )
    expect(body.groups.map(kindOf)).toEqual(['likeGroup', 'replyNotification'])
    expect(kindJson(body.groups[0])).toEqual({
      $type: `${NS}#likeGroup`,
      post: bsky(VIEWER, 'feed.post', 'mine'),
      items: [{actor: alice.did}],
    })
    expect(JSON.stringify(body)).not.toContain('town.delve')
  })

  it('copies the request headers and signal onto every sub-request', async () => {
    const notifications = [like(alice, MY_POST, 1)]
    const controller = new AbortController()
    const inputs: [RequestInfo | URL, RequestInit | undefined][] = [
      [groupedUrl(), {headers: HEADERS, signal: controller.signal}],
      [new URL(groupedUrl()), {headers: new Headers(HEADERS)}],
      [new Request(groupedUrl(), {headers: HEADERS}), undefined],
    ]
    for (const [input, init] of inputs) {
      const {fetch: delveFetch, calls} = createServer(notifications)
      const res = await delveFetch(input, init)
      expect(res.status).toBe(200)
      expect(calls.length).toBeGreaterThan(1)
      for (const call of calls) {
        expect(call.url.origin).toBe(ORIGIN)
        for (const [name, value] of Object.entries(HEADERS)) {
          expect(call.headers.get(name)).toBe(value)
        }
        if (init?.signal) expect(call.signal).toBe(init.signal)
      }
    }
  })

  it('groups likes and reposts by post and follows together', async () => {
    const {fetch: delveFetch} = createServer([
      like(alice, MY_POST, 1),
      like(bob, MY_POST, 2, true),
      like(carol, MY_OTHER_POST, 3),
      follow(dan, 4),
      repost(alice, MY_POST, 5),
      like(bob, MY_POST, 6, true),
      viaRepost('like-via-repost', alice, 7),
      viaRepost('repost-via-repost', bob, 8),
      follow(erin, 9),
      viaRepost('like-via-repost', carol, 10),
      like(alice, MY_FEED, 11),
      repost(bob, MY_POST, 12),
      like(bob, MY_FEED, 13),
    ])

    const {groups} = await getGrouped(delveFetch)

    expect(groups.map(kindOf)).toEqual([
      'likeGroup',
      'likeGroup',
      'followGroup',
      'repostGroup',
      'likeViaRepostGroup',
      'repostViaRepostGroup',
      'generatorLikeGroup',
    ])
    const [likes, otherLikes, follows, reposts, likesVia, repostsVia, feed] =
      groups

    // bob liked twice, but counts once
    expect(likes.count).toBe(2)
    expect(kindJson(likes).items).toEqual([
      {actor: alice.did},
      {actor: bob.did},
    ])
    expect(likes.isRead).toBe(false)
    expect(likes.indexedAt).toBe(ago(1))
    expect(otherLikes.count).toBe(1)

    expect(kindJson(follows).items).toEqual([
      {actor: dan.did},
      {actor: erin.did},
    ])
    expect(kindJson(reposts).items).toEqual([
      {actor: alice.did},
      {actor: bob.did},
    ])
    expect(kindJson(likesVia)).toEqual({
      $type: `${NS}#likeViaRepostGroup`,
      post: bsky(dan.did, 'feed.post', 'theirs'),
      viaRepost: bsky(VIEWER, 'feed.repost', 'boost'),
      items: [{actor: alice.did}, {actor: carol.did}],
    })
    expect(kindJson(repostsVia).items).toEqual([{actor: bob.did}])
    expect(kindJson(feed)).toEqual({
      $type: `${NS}#generatorLikeGroup`,
      generator: bsky(VIEWER, 'feed.generator', 'cats'),
      items: [{actor: alice.did}, {actor: bob.did}],
    })

    const ids = groups.map(group => group.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every(id => id.length <= 256)).toBe(true)
  })

  it('marks a group read only when every notification in it is', async () => {
    const {fetch: delveFetch} = createServer([
      like(alice, MY_POST, 1, true),
      like(bob, MY_POST, 2, true),
      like(carol, MY_OTHER_POST, 3, true),
      like(dan, MY_OTHER_POST, 4, false),
    ])

    const {groups} = await getGrouped(delveFetch)

    expect(groups.map(group => group.isRead)).toEqual([true, false])
  })

  it('keeps posts, verifications and joins as single notifications', async () => {
    const reply2 = town(carol.did, 'feed.post', 'reply2')
    const {fetch: delveFetch} = createServer([
      postNotif('reply', bob, 'reply1', 1, MY_POST),
      postNotif('reply', carol, 'reply2', 2, MY_POST),
      postNotif('quote', dan, 'quote', 3, THEIR_POST),
      postNotif('mention', erin, 'mention', 4),
      postNotif('subscribed-post', friend, 'news', 5, reply2),
      notif('verified', alice, 6),
      notif('unverified', alice, 7),
      notif('starterpack-joined', bob, 8, {reasonSubject: MY_PACK}),
      notif('contact-match', carol, 9),
      // Nothing to show these as
      notif('like', dan, 10, {reasonSubject: town(VIEWER, 'graph.list', 'x')}),
      notif('something-new', dan, 11),
      postNotif('reply', dan, 'orphan', 12),
    ])

    const {groups} = await getGrouped(delveFetch)

    expect(groups.map(kindOf)).toEqual([
      'replyNotification',
      'replyNotification',
      'quoteNotification',
      'mentionNotification',
      'subscribedPostGroup',
      'verifiedNotification',
      'unverifiedNotification',
      'starterPackJoinedNotification',
      'contactMatchNotification',
    ])
    expect(groups.every(group => group.count === 1)).toBe(true)
    expect(kindJson(groups[0])).toEqual({
      $type: `${NS}#replyNotification`,
      post: bsky(bob.did, 'feed.post', 'reply1'),
      parent: bsky(VIEWER, 'feed.post', 'mine'),
    })
    expect(kindJson(groups[2])).toEqual({
      $type: `${NS}#quoteNotification`,
      post: bsky(dan.did, 'feed.post', 'quote'),
      parent: bsky(dan.did, 'feed.post', 'theirs'),
    })
    expect(kindJson(groups[3])).toEqual({
      $type: `${NS}#mentionNotification`,
      post: bsky(erin.did, 'feed.post', 'mention'),
    })
    expect(kindJson(groups[4])).toEqual({
      $type: `${NS}#subscribedPostGroup`,
      items: [
        {
          actor: friend.did,
          post: bsky(friend.did, 'feed.post', 'news'),
          parent: bsky(carol.did, 'feed.post', 'reply2'),
        },
      ],
    })
    expect(kindJson(groups[5])).toEqual({
      $type: `${NS}#verifiedNotification`,
      actor: alice.did,
    })
    expect(kindJson(groups[7])).toEqual({
      $type: `${NS}#starterPackJoinedNotification`,
      actor: bob.did,
      starterPack: bsky(VIEWER, 'graph.starterpack', 'pals'),
    })
  })

  it('gathers new posts from notified accounts within two days', async () => {
    const {fetch: delveFetch} = createServer([
      postNotif('subscribed-post', friend, 'news', 1),
      like(alice, MY_POST, 2),
      postNotif('subscribed-post', dan, 'quote', 3, THEIR_POST),
      // Three days older than the newest, so it starts a group of its own
      postNotif('subscribed-post', friend, 'old', 3 * 24 * 60),
    ])

    const {groups} = await getGrouped(delveFetch)

    expect(groups.map(kindOf)).toEqual([
      'subscribedPostGroup',
      'likeGroup',
      'subscribedPostGroup',
    ])
    expect(groups.map(group => group.count)).toEqual([2, 1, 1])
    expect(kindJson(groups[0])).toEqual({
      $type: `${NS}#subscribedPostGroup`,
      items: [
        {actor: friend.did, post: bsky(friend.did, 'feed.post', 'news')},
        {
          actor: dan.did,
          post: bsky(dan.did, 'feed.post', 'quote'),
          parent: bsky(dan.did, 'feed.post', 'theirs'),
        },
      ],
    })
    expect(kindJson(groups[2]).items).toEqual([
      {actor: friend.did, post: bsky(friend.did, 'feed.post', 'old')},
    ])
  })

  it('tells follow-backs from follows by when the viewer followed', async () => {
    const followedFirst = person('first', {following: followUriAt(VIEWER, 60)})
    const followedLater = person('later', {following: followUriAt(VIEWER, 5)})
    const {fetch: delveFetch} = createServer([
      follow(followedFirst, 10),
      follow(followedLater, 20),
      follow(alice, 30),
    ])

    const {groups} = await getGrouped(delveFetch)

    expect(groups.map(kindOf)).toEqual([
      'followBackNotification',
      'followGroup',
    ])
    expect(kindJson(groups[0]).actor).toBe(followedFirst.did)
    expect(kindJson(groups[1]).items).toEqual([
      {actor: followedLater.did},
      {actor: alice.did},
    ])
  })

  it('attributes follows to the starter pack they came through', async () => {
    const pack = {
      ...STARTER_PACKS[1],
      $type: 'town.delve.graph.defs#starterPackViewBasic',
    }
    const {fetch: delveFetch, calls} = createServer([
      follow(alice, 1, pack),
      follow(bob, 2),
      follow(dan, 3, pack),
    ])

    const {groups, relatedViews = []} = await getGrouped(delveFetch)

    expect(groups.map(group => kindJson(group).items)).toEqual([
      [
        {
          actor: alice.did,
          starterPack: bsky(carol.did, 'graph.starterpack', 'crew'),
        },
        {
          actor: dan.did,
          starterPack: bsky(carol.did, 'graph.starterpack', 'crew'),
        },
      ],
      [{actor: bob.did}],
    ])
    // The notification carried the view, so it isn't loaded again
    expect(calls.map(call => call.method)).toEqual([LIST])
    expect(relatedViews).toContainEqual(
      expect.objectContaining({
        $type: 'app.bsky.graph.defs#starterPackViewBasic',
        uri: bsky(carol.did, 'graph.starterpack', 'crew'),
      }),
    )
  })

  describe('feeds', () => {
    const notifications = [
      like(friend, MY_POST, 1),
      follow(alice, 2),
      postNotif('reply', bob, 'reply1', 3, MY_POST),
      postNotif('subscribed-post', friend, 'news', 4),
      follow(bob, 5),
      postNotif('quote', dan, 'quote', 6),
      postNotif('mention', erin, 'mention', 7),
      like(alice, MY_POST, 8),
    ]

    it.each([
      [
        'all',
        [],
        [
          'likeGroup',
          'followGroup',
          'replyNotification',
          'subscribedPostGroup',
          'quoteNotification',
          'mentionNotification',
        ],
      ],
      ['people-i-follow', [], ['likeGroup', 'subscribedPostGroup']],
      ['followers', ['follow'], ['followGroup', 'followGroup']],
      [
        'conversations',
        ['reply', 'quote', 'mention'],
        ['replyNotification', 'quoteNotification', 'mentionNotification'],
      ],
      ['activity', ['subscribed-post'], ['subscribedPostGroup']],
    ])(
      '%s asks for reasons %j and holds the right kinds',
      async (feed, reasons, kinds) => {
        for (const ignoreReasons of [false, true]) {
          const {fetch: delveFetch, calls} = createServer(notifications, {
            ignoreReasons,
          })

          const {groups} = await getGrouped(delveFetch, {feed})

          expect(
            listCalls(calls)[0].url.searchParams.getAll('reasons'),
          ).toEqual(reasons)
          expect(groups.map(kindOf)).toEqual(kinds)
        }
      },
    )

    it('keeps people-i-follow to authors the viewer follows', async () => {
      const {fetch: delveFetch} = createServer(notifications)

      const {groups} = await getGrouped(delveFetch, {feed: 'people-i-follow'})

      expect(kindJson(groups[0]).items).toEqual([{actor: friend.did}])
    })

    it('lists each follower on their own in followers', async () => {
      const {fetch: delveFetch} = createServer(notifications)

      const {groups} = await getGrouped(delveFetch, {feed: 'followers'})

      expect(groups.map(group => kindJson(group).items)).toEqual([
        [{actor: alice.did}],
        [{actor: bob.did}],
      ])
    })

    it('rejects a feed it does not know', async () => {
      const {fetch: delveFetch, calls} = createServer(notifications)

      const res = await delveFetch(groupedUrl({feed: 'nope'}), {
        headers: HEADERS,
      })

      expect(res.status).toBe(400)
      expect(calls).toEqual([])
    })
  })

  describe('paging', () => {
    it('passes the cursor through and returns the page cursor and seenAt', async () => {
      const replies = Array.from({length: 7}, (_, i) =>
        postNotif('reply', bob, `reply${i}`, i + 1, MY_POST),
      )
      const {fetch: delveFetch, calls} = createServer(replies)

      const pages: OutputBody[] = []
      let cursor: string | undefined
      do {
        const page = await getGrouped(delveFetch, {
          feed: 'conversations',
          limit: '3',
          ...(cursor ? {cursor} : {}),
        })
        pages.push(page)
        cursor = page.cursor
      } while (cursor && pages.length < 10)

      expect(pages.map(page => page.groups.length)).toEqual([3, 3, 1])
      expect(pages.map(page => page.cursor)).toEqual([
        'page-3',
        'page-6',
        undefined,
      ])
      expect(pages.every(page => page.seenAt === SEEN_AT)).toBe(true)
      expect(
        listCalls(calls).map(call => call.url.searchParams.get('cursor')),
      ).toEqual([null, 'page-3', 'page-6'])
      const posts = pages.flatMap(page =>
        page.groups.map(group => kindJson(group).post),
      )
      expect(posts).toEqual(
        replies.map(n => String(n.uri).replace('town.delve.', 'app.bsky.')),
      )
    })

    it('stops at limit groups without skipping notifications', async () => {
      const {fetch: delveFetch, calls} = createServer([
        like(alice, MY_POST, 1),
        like(bob, MY_POST, 2),
        follow(carol, 3),
        like(carol, MY_POST, 4),
        postNotif('reply', bob, 'reply1', 5, MY_POST),
        follow(dan, 6),
        like(dan, MY_OTHER_POST, 7),
      ])

      const first = await getGrouped(delveFetch, {limit: '2'})

      // 7 make 4 groups, so the first 4, which make 2, are asked for again
      expect(
        listCalls(calls).map(call => call.url.searchParams.get('limit')),
      ).toEqual(['8', '4'])
      expect(first.groups.map(kindOf)).toEqual(['likeGroup', 'followGroup'])
      expect(first.groups[0].count).toBe(3)
      expect(first.cursor).toBe('page-4')

      const second = await getGrouped(delveFetch, {
        limit: '2',
        cursor: first.cursor!,
      })
      expect(second.groups.map(kindOf)).toEqual([
        'replyNotification',
        'followGroup',
      ])
    })

    it('asks for a full page when the first makes too few groups', async () => {
      const likes = Array.from({length: 8}, (_, i) =>
        like(person(`fan${i}`), MY_POST, i + 1),
      )
      const {fetch: delveFetch, calls} = createServer([
        ...likes,
        postNotif('reply', bob, 'reply1', 10, MY_POST),
        postNotif('reply', carol, 'reply2', 11, MY_POST),
      ])

      const {groups, cursor} = await getGrouped(delveFetch, {limit: '2'})

      // 8 make one group, 100 make three, and the first 9 make two
      expect(
        listCalls(calls).map(call => call.url.searchParams.get('limit')),
      ).toEqual(['8', '100', '9'])
      expect(groups.map(kindOf)).toEqual(['likeGroup', 'replyNotification'])
      expect(groups[0].count).toBe(8)
      expect(cursor).toBe('page-9')
    })
  })

  describe('relatedViews', () => {
    it('keeps only profileViewBasic fields of the authors', async () => {
      const {fetch: delveFetch} = createServer([like(friend, MY_POST, 1)])

      const {relatedViews = []} = await getGrouped(delveFetch)

      expect(relatedViews[0]).toEqual({
        $type: 'app.bsky.actor.defs#profileViewBasic',
        did: friend.did,
        handle: friend.handle,
        displayName: friend.displayName,
        createdAt: friend.createdAt,
        labels: [],
        viewer: {following: friend.viewer.following},
      })
    })

    it('includes the profiles of the newest 10 actors in a group', async () => {
      const likers = Array.from({length: 12}, (_, i) => person(`liker${i}`))
      const {fetch: delveFetch} = createServer(
        likers.map((p, i) => like(p, MY_POST, i + 1)),
      )

      const {groups, relatedViews = []} = await getGrouped(delveFetch)

      expect(groups[0].count).toBe(12)
      expect(kindJson(groups[0]).items).toHaveLength(12)
      const profiles = relatedViews.filter(
        view => view.$type === 'app.bsky.actor.defs#profileViewBasic',
      )
      expect(profiles.map(view => (view as {did: string}).did)).toEqual(
        likers.slice(0, 10).map(p => p.did),
      )
    })

    it('loads posts 25 at a time and marks missing ones not found', async () => {
      const posts = Array.from({length: 30}, (_, i) =>
        town(VIEWER, 'feed.post', `p${i}`),
      )
      const {fetch: delveFetch, calls} = createServer([
        ...posts.map((post, i) => like(alice, post, i + 1)),
        like(alice, MY_POST, 40),
      ])

      const {relatedViews = []} = await getGrouped(delveFetch, {limit: '50'})

      const postCalls = calls.filter(call => call.method === GET_POSTS)
      expect(
        postCalls.map(call => call.url.searchParams.getAll('uris').length),
      ).toEqual([25, 6])
      expect(relatedViews).toContainEqual(
        expect.objectContaining({
          $type: 'app.bsky.feed.defs#postView',
          uri: bsky(VIEWER, 'feed.post', 'mine'),
        }),
      )
      expect(relatedViews).toContainEqual({
        $type: 'app.bsky.feed.defs#notFoundPost',
        uri: bsky(VIEWER, 'feed.post', 'p0'),
        notFound: true,
      })
    })

    it('loads feed generators and starter packs', async () => {
      const {fetch: delveFetch, calls} = createServer([
        like(alice, MY_FEED, 1),
        notif('starterpack-joined', bob, 2, {reasonSubject: MY_PACK}),
      ])

      const {relatedViews = []} = await getGrouped(delveFetch)

      expect(calls.map(call => call.method).sort()).toEqual(
        [LIST, GET_GENERATORS, GET_STARTER_PACKS].sort(),
      )
      expect(relatedViews).toContainEqual(
        expect.objectContaining({
          $type: 'app.bsky.feed.defs#generatorView',
          uri: bsky(VIEWER, 'feed.generator', 'cats'),
        }),
      )
      expect(relatedViews).toContainEqual(
        expect.objectContaining({
          $type: 'app.bsky.graph.defs#starterPackViewBasic',
          uri: bsky(VIEWER, 'graph.starterpack', 'pals'),
        }),
      )
    })
  })

  describe('errors', () => {
    const expired = () =>
      json({error: 'ExpiredToken', message: 'Token has expired'}, 400)
    const unauthorized = () =>
      json({error: 'AuthenticationRequired', message: 'Who are you?'}, 401)

    it.each([
      ['listNotifications', LIST, expired],
      ['listNotifications', LIST, unauthorized],
      ['getPosts', GET_POSTS, () => json({error: 'InternalServerError'}, 500)],
      ['getFeedGenerators', GET_GENERATORS, unauthorized],
      ['getStarterPacks', GET_STARTER_PACKS, expired],
    ])(
      'returns a failed %s response unchanged',
      async (_name, method, respond) => {
        const failure = respond()
        const expected = (await failure.clone().json()) as Json
        const {fetch: delveFetch} = createServer(
          [
            like(alice, MY_POST, 1),
            like(bob, MY_FEED, 2),
            notif('starterpack-joined', carol, 3, {reasonSubject: MY_PACK}),
          ],
          {overrides: {[method]: () => failure}},
        )

        const res = await delveFetch(groupedUrl(), {headers: HEADERS})

        expect(res.status).toBe(failure.status)
        expect(await res.json()).toEqual(expected)
      },
    )

    it('leaves out extras that fail for other reasons', async () => {
      const {fetch: delveFetch} = createServer(
        [
          like(alice, MY_POST, 1),
          notif('starterpack-joined', carol, 2, {reasonSubject: MY_PACK}),
        ],
        {
          overrides: {
            [GET_STARTER_PACKS]: () =>
              json({error: 'MethodNotImplemented'}, 501),
          },
        },
      )

      const {groups, relatedViews = []} = await getGrouped(delveFetch)

      expect(groups.map(kindOf)).toEqual([
        'likeGroup',
        'starterPackJoinedNotification',
      ])
      expect(
        relatedViews.some(
          view => view.$type === 'app.bsky.graph.defs#starterPackViewBasic',
        ),
      ).toBe(false)
    })
  })

  it('renders through the app client and hydration', async () => {
    const {fetch: delveFetch} = createServer([
      like(alice, MY_POST, 1),
      like(bob, MY_POST, 2),
      repost(carol, MY_POST, 3),
      viaRepost('like-via-repost', alice, 4),
      viaRepost('repost-via-repost', bob, 5),
      follow(dan, 6),
      follow(person('back', {following: followUriAt(VIEWER, 100)}), 7),
      like(erin, MY_FEED, 8),
      postNotif('reply', bob, 'reply1', 9, MY_POST),
      postNotif(
        'reply',
        carol,
        'reply2',
        10,
        town(dan.did, 'feed.post', 'gone'),
      ),
      postNotif('quote', dan, 'quote', 11, THEIR_POST),
      postNotif('mention', erin, 'mention', 12),
      postNotif('subscribed-post', friend, 'news', 13),
      notif('verified', alice, 14),
      notif('unverified', alice, 15),
      notif('starterpack-joined', bob, 16, {reasonSubject: MY_PACK}),
      notif('contact-match', carol, 17),
    ])
    const client = createLexClient({
      did: VIEWER,
      fetchHandler: (path, init) => {
        const headers = new Headers(init.headers)
        headers.set('authorization', HEADERS.authorization)
        headers.set('atproto-proxy', HEADERS['atproto-proxy'])
        return delveFetch(new URL(path, ORIGIN), {...init, headers})
      },
    })

    const res = await client.call(
      app.bsky.notification.getGroupedNotifications,
      {feed: 'all', limit: 30},
    )
    const page = hydratePage(res, {viewerDid: VIEWER})

    expect(page.cursor).toBeUndefined()
    expect(page.seenAt).toBe(SEEN_AT)
    expect(page.notifications.map(n => n.type)).toEqual([
      'like',
      'repost',
      'likeViaRepost',
      'repostViaRepost',
      'follow',
      'followBack',
      'generatorLike',
      'reply',
      'reply',
      'quote',
      'mention',
      'subscribedPost',
      'verified',
      'unverified',
      'starterPackJoined',
      'contactMatch',
    ])
    const [likes] = page.notifications as Extract<
      NotificationView,
      {type: 'like'}
    >[]
    expect(likes.actors.map(actor => actor.handle)).toEqual([
      alice.handle,
      bob.handle,
    ])
    expect(likes.post.uri).toBe(bsky(VIEWER, 'feed.post', 'mine'))
    const replies = page.notifications.filter(
      (n): n is Extract<NotificationView, {type: 'reply'}> =>
        n.type === 'reply',
    )
    expect(replies.map(n => n.parent.type)).toEqual(['post', 'notFound'])
  })
})
