import {describe, expect, it} from '@jest/globals'

import {parseActorGroups} from '../groups'

describe('parseActorGroups', () => {
  it('reads each group once, with its name and handle, and the cursor', () => {
    expect(
      parseActorGroups({
        groups: [
          {did: 'did:plc:a', handle: 'a.groups.delve.town', displayName: 'A'},
          {did: 'did:plc:a', handle: 'dup.groups.delve.town'},
          {did: 'did:plc:b', name: 'B by name'},
          {did: 'not-a-did'},
          null,
          'junk',
        ],
        cursor: 'next',
      }),
    ).toEqual({
      groups: [
        {did: 'did:plc:a', handle: 'a.groups.delve.town', displayName: 'A'},
        {did: 'did:plc:b', displayName: 'B by name'},
      ],
      cursor: 'next',
    })
  })

  it('gives no groups for an answer it cannot read', () => {
    expect(parseActorGroups(undefined)).toEqual({groups: []})
    expect(parseActorGroups({groups: 'x'})).toEqual({groups: []})
  })
})
