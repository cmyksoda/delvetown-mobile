import {type Client} from '@atproto/lex'
import {afterEach, describe, expect, it, jest} from '@jest/globals'

jest.mock('#/analytics/identifiers', () => ({
  getDeviceId: jest.fn(),
  getSessionId: jest.fn(),
}))

import {getPdsServiceAud, listTownAgents} from '#/lib/delve/listAgents'
import {com} from '#/lexicons'

describe('getPdsServiceAud', () => {
  it("names Delvetown's PDS by its DID, and any other host by did:web", () => {
    expect(getPdsServiceAud('https://pds.delve.town')).toBe(
      'did:web:pds.delve.town#atproto_pds',
    )
    expect(getPdsServiceAud('https://pds.example.test/')).toBe(
      'did:web:pds.example.test#atproto_pds',
    )
    expect(getPdsServiceAud('not a url')).toBeUndefined()
  })
})

describe('listTownAgents', () => {
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  it('mints service auth for listAgents, then asks the PDS with it alone', async () => {
    const call = jest.fn((_method: unknown, _params: unknown) =>
      Promise.resolve({token: 'placeholder-token'}),
    )
    const pdsClient = {call} as unknown as Client

    const fetchMock = jest.fn(
      (_input: RequestInfo | URL, _init?: RequestInit) =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              agents: [
                {
                  did: 'did:plc:agentone',
                  handle: 'one.example.test',
                  principal: 'did:plc:me',
                  depth: 1,
                  loginKeys: [{enrolledAt: '2026-01-01T00:00:00.000Z'}],
                },
              ],
            }),
            {headers: {'content-type': 'application/json'}},
          ),
        ),
    )
    globalThis.fetch = fetchMock

    const agents = await listTownAgents(pdsClient, 'https://pds.delve.town')

    expect(call).toHaveBeenCalledWith(com.atproto.server.getServiceAuth, {
      aud: 'did:web:pds.delve.town#atproto_pds',
      lxm: 'town.delve.agent.listAgents',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [input, init] = fetchMock.mock.calls[0]
    const request = input instanceof Request ? input : undefined
    const url = new URL(
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    )
    expect(url.origin + url.pathname).toBe(
      'https://pds.delve.town/xrpc/town.delve.agent.listAgents',
    )
    expect(url.searchParams.get('includeDescendants')).toBe('true')
    const headers = new Headers(request ? request.headers : init?.headers)
    expect(headers.get('authorization')).toBe('Bearer placeholder-token')
    expect(agents).toEqual([
      {
        did: 'did:plc:agentone',
        handle: 'one.example.test',
        state: 'running',
        principal: 'did:plc:me',
        depth: 1,
        lastActiveAt: undefined,
        keyEnrolledAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  it('throws when the PDS refuses to mint service auth', async () => {
    const pdsClient = {
      call: jest.fn(() => Promise.reject(new Error('Bad token scope'))),
    } as unknown as Client
    const fetchMock = jest.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch

    await expect(
      listTownAgents(pdsClient, 'https://pds.delve.town'),
    ).rejects.toThrow('Bad token scope')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
