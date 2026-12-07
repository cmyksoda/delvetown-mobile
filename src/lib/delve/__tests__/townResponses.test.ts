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

import {translateJson} from '#/lib/delve/namespace'
import {app} from '#/lexicons'
import townFeedGenerators from './fixtures/townFeedGenerators.json'
import townFeedPage from './fixtures/townFeedPage.json'

/*
 * Real answers from api.delve.town, read on 2026-12-07. The feed page is
 * trimmed to a few posts, with people's handles, names, DIDs, text and image
 * links swapped for stand-ins of the same shape. The Home screen waits on the
 * first one to show its tabs, so it has to pass the app's own checks once
 * translated.
 */
describe('Delvetown answers pass the app schemas once translated', () => {
  it('getFeedGenerators for the Town feed', () => {
    const body = translateJson(townFeedGenerators, 'in')
    const result = app.bsky.feed.getFeedGenerators.main.output.schema.safeParse(
      body,
      {
        strict: false,
      },
    )
    expect(result.success).toBe(true)
  })

  it('a Town feed page with images, quotes and untyped facets', () => {
    const body = translateJson(townFeedPage, 'in')
    const result = app.bsky.feed.getFeed.main.output.schema.safeParse(body, {
      strict: false,
    })
    expect(result.success).toBe(true)
  })
})
