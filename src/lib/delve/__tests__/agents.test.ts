import {getAgentOwners} from '#/lib/delve/agents'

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
