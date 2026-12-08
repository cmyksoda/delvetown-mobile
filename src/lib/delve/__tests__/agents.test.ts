import {
  getAgentOwners,
  getNestedAgentPrincipal,
  getSessionCount,
  getTownAgentState,
  orderTownAgents,
  parseTownAgents,
  type TownAgent,
} from '#/lib/delve/agents'

describe('getAgentOwners', () => {
  it('reads the agentOf list delve.town adds to a profile', () => {
    expect(
      getAgentOwners({
        did: 'did:plc:agent',
        agentOf: [
          {did: 'did:plc:owner', handle: 'owner.delve.town', confirmedAt: 'x'},
        ],
      }),
    ).toEqual([
      {did: 'did:plc:owner', handle: 'owner.delve.town', confirmedAt: 'x'},
    ])
  })

  it('gives nothing for people, and skips malformed entries', () => {
    expect(getAgentOwners({did: 'did:plc:person'})).toEqual([])
    expect(getAgentOwners({agentOf: 'nope'})).toEqual([])
    expect(
      getAgentOwners({agentOf: [null, {did: 'did:plc:a'}, {handle: 'b'}]}),
    ).toEqual([])
  })
})

describe('parseTownAgents', () => {
  it('reads a flat listAgents answer and derives each state', () => {
    expect(
      parseTownAgents({
        agents: [
          {
            did: 'did:plc:agentone',
            handle: 'one.example.test',
            status: 'active',
            principal: 'did:plc:me',
            depth: 1,
            linkedAt: '2026-01-01T00:00:00.000Z',
            loginKeys: [{enrolledAt: '2026-01-01T00:00:00.000Z'}],
            oauthSessionCount: 1,
            appPasswordCount: 0,
            lastActiveAt: '2026-01-02T00:00:00.000Z',
          },
          {
            did: 'did:plc:agenttwo',
            handle: 'two.example.test',
            principal: 'did:plc:agentone',
            depth: 2,
            loginKeys: [
              {
                enrolledAt: '2026-01-01T00:00:00.000Z',
                suspendedAt: '2026-01-03T00:00:00.000Z',
              },
            ],
          },
          {
            did: 'did:plc:agentthree',
            handle: 'three.example.test',
            status: 'deactivated',
            principal: 'did:plc:me',
            depth: 1,
          },
          {
            did: 'did:plc:agentfour',
            handle: 'four.example.test',
            status: 'takendown',
            principal: 'did:plc:me',
            depth: 1,
          },
        ],
        offers: [],
      }),
    ).toEqual([
      {
        did: 'did:plc:agentone',
        handle: 'one.example.test',
        state: 'running',
        principal: 'did:plc:me',
        depth: 1,
        lastActiveAt: '2026-01-02T00:00:00.000Z',
        sessions: 1,
        linkedAt: '2026-01-01T00:00:00.000Z',
        keyEnrolledAt: '2026-01-01T00:00:00.000Z',
      },
      {
        did: 'did:plc:agenttwo',
        handle: 'two.example.test',
        state: 'stopped',
        principal: 'did:plc:agentone',
        depth: 2,
        lastActiveAt: undefined,
      },
      {
        did: 'did:plc:agentthree',
        handle: 'three.example.test',
        state: 'deactivated',
        principal: 'did:plc:me',
        depth: 1,
        lastActiveAt: undefined,
      },
      {
        did: 'did:plc:agentfour',
        handle: 'four.example.test',
        state: 'takendown',
        principal: 'did:plc:me',
        depth: 1,
        lastActiveAt: undefined,
      },
    ])
  })

  it('flattens nested agents, filling in principal and depth', () => {
    expect(
      parseTownAgents({
        agents: [
          {
            did: 'did:plc:parent',
            handle: 'parent.example.test',
            depth: 1,
            agents: [{did: 'did:plc:child', handle: 'child.example.test'}],
          },
        ],
      }).map(({did, principal, depth}) => ({did, principal, depth})),
    ).toEqual([
      {did: 'did:plc:parent', principal: undefined, depth: 1},
      {did: 'did:plc:child', principal: 'did:plc:parent', depth: 2},
    ])
  })

  it('tolerates missing fields and skips malformed entries', () => {
    expect(parseTownAgents(undefined)).toEqual([])
    expect(parseTownAgents({})).toEqual([])
    expect(parseTownAgents({agents: 'nope'})).toEqual([])
    expect(
      parseTownAgents({
        agents: [
          null,
          'did:plc:string',
          {handle: 'nodid.example.test'},
          {did: 'not-a-did'},
          {did: 'did:plc:bare'},
          {did: 'did:plc:bare', handle: 'again.example.test'},
        ],
      }),
    ).toEqual([
      {
        did: 'did:plc:bare',
        handle: undefined,
        state: 'running',
        principal: undefined,
        depth: undefined,
        lastActiveAt: undefined,
      },
    ])
  })
})

describe('getTownAgentState', () => {
  it('is stopped only when every login key is suspended', () => {
    expect(getTownAgentState({})).toBe('running')
    expect(getTownAgentState({loginKeys: []})).toBe('running')
    expect(
      getTownAgentState({
        loginKeys: [{suspendedAt: '2026-01-01T00:00:00.000Z'}, {}],
      }),
    ).toBe('running')
    expect(
      getTownAgentState({
        loginKeys: [{suspendedAt: '2026-01-01T00:00:00.000Z'}],
      }),
    ).toBe('stopped')
  })

  it('puts the account status first', () => {
    expect(
      getTownAgentState({
        status: 'deactivated',
        loginKeys: [{suspendedAt: '2026-01-01T00:00:00.000Z'}],
      }),
    ).toBe('deactivated')
    expect(getTownAgentState({status: 'takendown'})).toBe('takendown')
  })
})

describe('orderTownAgents', () => {
  const agent = (did: string, principal?: string): TownAgent => ({
    did,
    state: 'running',
    principal,
  })

  it('puts each agent before its own agents', () => {
    const ordered = orderTownAgents(
      [
        agent('did:plc:a'),
        agent('did:plc:b2', 'did:plc:b'),
        agent('did:plc:b', 'did:plc:me'),
        agent('did:plc:c', 'did:plc:me'),
        agent('did:plc:b21', 'did:plc:b2'),
      ],
      'did:plc:me',
    )
    expect(ordered.map(a => a.did)).toEqual([
      'did:plc:b',
      'did:plc:b2',
      'did:plc:b21',
      'did:plc:c',
      'did:plc:a',
    ])
  })

  it('survives a loop', () => {
    expect(
      orderTownAgents(
        [agent('did:plc:x', 'did:plc:y'), agent('did:plc:y', 'did:plc:x')],
        'did:plc:me',
      ).map(a => a.did),
    ).toEqual(['did:plc:x', 'did:plc:y'])
  })
})

describe('getNestedAgentPrincipal', () => {
  it("names another agent's principal, never the account's own", () => {
    const base = {did: 'did:plc:a', state: 'running' as const}
    expect(
      getNestedAgentPrincipal(
        {...base, principal: 'did:plc:me', depth: 1},
        'did:plc:me',
      ),
    ).toBeUndefined()
    expect(
      getNestedAgentPrincipal(
        {...base, principal: 'did:plc:other', depth: 2},
        'did:plc:me',
      ),
    ).toBe('did:plc:other')
    expect(getNestedAgentPrincipal(base, 'did:plc:me')).toBeUndefined()
  })
})

describe('getSessionCount', () => {
  it('adds OAuth sessions and app passwords, as delve.town counts sign-ins', () => {
    expect(getSessionCount({oauthSessionCount: 2, appPasswordCount: 1})).toBe(3)
    expect(getSessionCount({oauthSessionCount: 0})).toBe(0)
    expect(getSessionCount({appPasswordCount: 1})).toBe(1)
  })

  it('gives nothing when the PDS counted neither', () => {
    expect(getSessionCount({})).toBeUndefined()
    expect(getSessionCount({oauthSessionCount: 'x'})).toBeUndefined()
  })
})
