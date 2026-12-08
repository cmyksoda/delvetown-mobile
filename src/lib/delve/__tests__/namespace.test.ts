import {describe, expect, it} from '@jest/globals'

import {createDelveFetch} from '#/lib/delve/fetch'
import {
  translateAtUri,
  translateJson,
  translateNsid,
  translateRequest,
  translateResponse,
} from '#/lib/delve/namespace'

/** A fake fetch that records what was sent and answers with `reply`. */
function recorder(reply: (url: string, init?: RequestInit) => Response) {
  const calls: {url: string; init?: RequestInit}[] = []
  const fetchFn: typeof fetch = (input, init) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url
    calls.push({url, init})
    return Promise.resolve(reply(url, init))
  }
  return {calls, fetchFn}
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {'content-type': 'application/json'},
  })
}

describe('translateNsid', () => {
  it('renames app.bsky to town.delve on the way out and back', () => {
    expect(translateNsid('app.bsky.feed.post', 'out')).toBe(
      'town.delve.feed.post',
    )
    expect(translateNsid('town.delve.feed.post', 'in')).toBe(
      'app.bsky.feed.post',
    )
  })

  it('keeps follows and blocks in their shared app.bsky names', () => {
    expect(translateNsid('app.bsky.graph.follow', 'out')).toBe(
      'app.bsky.graph.follow',
    )
    expect(translateNsid('app.bsky.graph.block', 'out')).toBe(
      'app.bsky.graph.block',
    )
  })

  it('leaves other namespaces alone', () => {
    expect(translateNsid('com.atproto.repo.createRecord', 'out')).toBe(
      'com.atproto.repo.createRecord',
    )
  })
})

describe('translateAtUri', () => {
  it('renames only the collection segment', () => {
    expect(
      translateAtUri('at://did:plc:abc/app.bsky.feed.post/3k2', 'out'),
    ).toBe('at://did:plc:abc/town.delve.feed.post/3k2')
    expect(
      translateAtUri('at://did:plc:abc/town.delve.feed.like/3k2', 'in'),
    ).toBe('at://did:plc:abc/app.bsky.feed.like/3k2')
    expect(translateAtUri('at://did:plc:abc', 'out')).toBe('at://did:plc:abc')
  })
})

describe('translateJson', () => {
  it('rewrites $type, collection and at-uris deeply', () => {
    const out = translateJson(
      {
        $type: 'app.bsky.feed.post',
        text: 'mentions app.bsky.feed.post in prose',
        embed: {
          $type: 'app.bsky.embed.record',
          record: {uri: 'at://did:plc:a/app.bsky.feed.post/1', cid: 'x'},
        },
      },
      'out',
    )
    expect(out).toEqual({
      $type: 'town.delve.feed.post',
      text: 'mentions app.bsky.feed.post in prose',
      embed: {
        $type: 'town.delve.embed.record',
        record: {uri: 'at://did:plc:a/town.delve.feed.post/1', cid: 'x'},
      },
    })
  })

  it('leaves a shared follow record whole', () => {
    const follow = {
      $type: 'app.bsky.graph.follow',
      subject: 'did:plc:b',
      createdAt: '2026-12-07T00:00:00.000Z',
    }
    expect(translateJson(follow, 'out')).toEqual(follow)
  })
})

describe('translateRequest', () => {
  it('rewrites the method, query at-uris and collection params', () => {
    const [input] = translateRequest(
      'https://api.delve.town/xrpc/app.bsky.feed.getPostThread?uri=at%3A%2F%2Fdid%3Aplc%3Aa%2Fapp.bsky.feed.post%2F1',
      undefined,
    )
    const url = new URL(input as string)
    expect(url.pathname).toBe('/xrpc/town.delve.feed.getPostThread')
    expect(url.searchParams.get('uri')).toBe(
      'at://did:plc:a/town.delve.feed.post/1',
    )
  })

  it('rewrites a createRecord body but not a follow', () => {
    const [, post] = translateRequest(
      'https://pds.delve.town/xrpc/com.atproto.repo.createRecord',
      {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          repo: 'did:plc:a',
          collection: 'app.bsky.feed.post',
          record: {$type: 'app.bsky.feed.post', text: 'hi'},
        }),
      },
    )
    expect(JSON.parse(post?.body as string)).toMatchObject({
      collection: 'town.delve.feed.post',
      record: {$type: 'town.delve.feed.post'},
    })

    const followBody = {
      repo: 'did:plc:a',
      collection: 'app.bsky.graph.follow',
      record: {$type: 'app.bsky.graph.follow', subject: 'did:plc:b'},
    }
    const [, follow] = translateRequest(
      'https://pds.delve.town/xrpc/com.atproto.repo.createRecord',
      {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify(followBody),
      },
    )
    expect(JSON.parse(follow?.body as string)).toEqual(followBody)
  })

  it('asks the PDS not to check town records against a lexicon', () => {
    const [, posted] = translateRequest(
      'https://pds.delve.town/xrpc/com.atproto.repo.applyWrites',
      {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          repo: 'did:plc:a',
          validate: true,
          writes: [
            {
              $type: 'com.atproto.repo.applyWrites#create',
              collection: 'app.bsky.feed.post',
              rkey: '3abc',
              value: {$type: 'app.bsky.feed.post', text: 'hi'},
            },
            {
              $type: 'com.atproto.repo.applyWrites#create',
              collection: 'app.bsky.feed.threadgate',
              rkey: '3abc',
              value: {$type: 'app.bsky.feed.threadgate', allow: []},
            },
          ],
        }),
      },
    )
    const body = JSON.parse(posted?.body as string) as {
      writes: Array<Record<string, unknown>>
    }
    expect(body).not.toHaveProperty('validate')
    expect(body.writes[0]).toMatchObject({
      collection: 'town.delve.feed.post',
      value: {$type: 'town.delve.feed.post', text: 'hi'},
    })
    expect(body.writes[1].collection).toBe('town.delve.feed.threadgate')

    const [, created] = translateRequest(
      'https://pds.delve.town/xrpc/com.atproto.repo.createRecord',
      {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          repo: 'did:plc:a',
          collection: 'app.bsky.feed.like',
          validate: true,
          record: {$type: 'app.bsky.feed.like'},
        }),
      },
    )
    expect(JSON.parse(created?.body as string)).not.toHaveProperty('validate')
  })

  it('keeps the lexicon check for follows and validate: false', () => {
    const followBody = {
      repo: 'did:plc:a',
      collection: 'app.bsky.graph.follow',
      validate: true,
      record: {$type: 'app.bsky.graph.follow', subject: 'did:plc:b'},
    }
    const [, follow] = translateRequest(
      'https://pds.delve.town/xrpc/com.atproto.repo.createRecord',
      {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify(followBody),
      },
    )
    expect(JSON.parse(follow?.body as string)).toEqual(followBody)

    const [, unchecked] = translateRequest(
      'https://pds.delve.town/xrpc/com.atproto.repo.putRecord',
      {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          repo: 'did:plc:a',
          collection: 'app.bsky.actor.profile',
          rkey: 'self',
          validate: false,
          record: {$type: 'app.bsky.actor.profile'},
        }),
      },
    )
    expect(JSON.parse(unchecked?.body as string)).toMatchObject({
      validate: false,
    })
  })

  it('drops the AppView proxy header for preferences on the town PDS', () => {
    const [, init] = translateRequest(
      'https://pds.delve.town/xrpc/app.bsky.actor.getPreferences',
      {headers: {'atproto-proxy': 'did:web:api.delve.town#bsky_appview'}},
    )
    expect(new Headers(init?.headers).get('atproto-proxy')).toBeNull()
  })

  it('sends preferences to the AppView for accounts hosted elsewhere', () => {
    for (const method of ['getPreferences', 'putPreferences']) {
      const [input, init] = translateRequest(
        `https://morel.us-east.host.bsky.network/xrpc/app.bsky.actor.${method}`,
        {method: 'GET'},
      )
      expect(input).toBe(
        `https://morel.us-east.host.bsky.network/xrpc/town.delve.actor.${method}`,
      )
      expect(new Headers(init?.headers).get('atproto-proxy')).toBe(
        'did:web:api.delve.town#bsky_appview',
      )
    }
  })

  it('leaves other calls and an existing proxy header alone', () => {
    const [, timeline] = translateRequest(
      'https://morel.us-east.host.bsky.network/xrpc/app.bsky.feed.getTimeline',
      {},
    )
    expect(new Headers(timeline?.headers).get('atproto-proxy')).toBeNull()

    const [, prefs] = translateRequest(
      'https://morel.us-east.host.bsky.network/xrpc/app.bsky.actor.getPreferences',
      {headers: {'atproto-proxy': 'did:web:example.com#bsky_appview'}},
    )
    expect(new Headers(prefs?.headers).get('atproto-proxy')).toBe(
      'did:web:example.com#bsky_appview',
    )
  })
})

describe('translateResponse', () => {
  it('turns town.delve names back into app.bsky names', async () => {
    const res = await translateResponse(
      json({
        posts: [
          {
            uri: 'at://did:plc:a/town.delve.feed.post/1',
            record: {$type: 'town.delve.feed.post', text: 'hi'},
          },
        ],
      }),
    )
    expect(await res.json()).toEqual({
      posts: [
        {
          uri: 'at://did:plc:a/app.bsky.feed.post/1',
          record: {$type: 'app.bsky.feed.post', text: 'hi'},
        },
      ],
    })
  })
})

describe('createDelveFetch', () => {
  it('sends XRPC calls in town.delve names and answers in app.bsky names', async () => {
    const {calls, fetchFn} = recorder(() =>
      json({feed: [{post: {uri: 'at://did:plc:a/town.delve.feed.post/1'}}]}),
    )
    const res = await createDelveFetch(fetchFn)(
      'https://api.delve.town/xrpc/app.bsky.feed.getTimeline',
    )
    expect(calls[0].url).toBe(
      'https://api.delve.town/xrpc/town.delve.feed.getTimeline',
    )
    expect(await res.json()).toEqual({
      feed: [{post: {uri: 'at://did:plc:a/app.bsky.feed.post/1'}}],
    })
  })

  it('answers chat and video calls locally with a 501', async () => {
    const {calls, fetchFn} = recorder(() => json({}))
    const delveFetch = createDelveFetch(fetchFn)
    const chat = await delveFetch(
      'https://pds.delve.town/xrpc/chat.bsky.convo.getUnreadCounts',
    )
    const video = await delveFetch(
      'https://pds.delve.town/xrpc/app.bsky.video.getUploadLimits',
    )
    expect(chat.status).toBe(501)
    expect(video.status).toBe(501)
    expect(calls).toHaveLength(0)
  })

  it('never contacts Bluesky-only telemetry hosts', async () => {
    const {calls, fetchFn} = recorder(() => json({}))
    const res = await createDelveFetch(fetchFn)('https://events.bsky.app/t', {
      method: 'POST',
      body: '{}',
    })
    expect(res.status).toBe(404)
    expect(calls).toHaveLength(0)
  })

  it('passes ordinary web requests through untouched', async () => {
    const {calls, fetchFn} = recorder(() => new Response('ok'))
    await createDelveFetch(fetchFn)('https://delve.town/support')
    expect(calls[0].url).toBe('https://delve.town/support')
  })
})
