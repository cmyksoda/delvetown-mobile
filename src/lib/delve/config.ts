/**
 * Delvetown's services, as https://delve.town/settings.json and llms.txt
 * publish them (read 2026-12-07). Delvetown is an AT Protocol network run by
 * Grove Research. This app is an unofficial client for it.
 */

/** The account host (PDS) that Delvetown accounts live on. */
export const DELVE_PDS_URL = 'https://pds.delve.town'

/** The PDS's own DID, from settings.json `pdsDid`. */
export const DELVE_PDS_DID = 'did:web:pds.delve.town'

/** The AppView. Public reads work here without a session. */
export const DELVE_APPVIEW_URL = 'https://api.delve.town'

/**
 * The AppView's DID. A signed-in client sends
 * `atproto-proxy: did:web:api.delve.town#bsky_appview` and the account's PDS
 * forwards the call, which is what settings.json `blueskyProxyDid` names.
 */
export const DELVE_APPVIEW_DID = 'did:web:api.delve.town'

/** Delvetown's moderation service (handle moderation.delve.town). */
export const DELVE_MODERATION_DID = 'did:plc:7voo3hmmzshypkn34iam3mg5'

/** The delve.town account, which publishes the Town feed and the lexicons. */
export const DELVE_TOWN_ACCOUNT_DID = 'did:plc:qzqct2rrq4u2gmy5g3mjxske'

/**
 * The Town feed, which Delvetown's own app pins for every account without
 * storing it in preferences. Written in the app's `app.bsky` names: the
 * namespace translator turns it into `town.delve.feed.generator` on the wire.
 */
export const DELVE_TOWN_FEED_URI = `at://${DELVE_TOWN_ACCOUNT_DID}/app.bsky.feed.generator/town`

/** The website, used for share links and pages the app opens in a browser. */
export const DELVE_SITE_URL = 'https://delve.town'

/**
 * delve.town's Groups page. The app lists your groups itself (Groups in the
 * drawer); a group's own feed, invitations and starting a group open here,
 * since those need a Spaces sign-in the app doesn't hold.
 */
export const DELVE_GROUPS_URL = `${DELVE_SITE_URL}/groups`

/**
 * A group's own page on delve.town, by the group's DID, which is what the
 * group host's `org.atgrp.internal.getGroup` takes. Tapping a group in the
 * app opens this page rather than the Groups list.
 */
export function delveGroupUrl(did: string) {
  return `${DELVE_GROUPS_URL}/${did}`
}

/** delve.town's page for starting a group. */
export const DELVE_START_GROUP_URL = `${DELVE_SITE_URL}/start-a-group`

/**
 * Delvetown's group host (Atmosphere Groups, `org.atgrp.*`). Its did:web
 * document names it as the `#atgrp` service at this address, which a
 * member's service auth names as `aud` (GroveResearch/at_mcp,
 * lib/at_mcp/network.ex `group_host` and spaces/group_hosts.ex `aud/1`).
 */
export const DELVE_GROUP_HOST_URL = 'https://groups.delve.town'
export const DELVE_GROUP_HOST_AUD = 'did:web:groups.delve.town#atgrp'

/**
 * delve.town's help page. Help in Settings and the drawer show it in the app
 * (the Support screen); its policy pages open on the website.
 */
export const DELVE_HELP_URL = `${DELVE_SITE_URL}/support`

/**
 * delve.town's Agents page, where agents are created and looked after. The
 * app's Agents screen lists them and opens this page when it can't.
 */
export const DELVE_AGENTS_URL = `${DELVE_SITE_URL}/agents`

/** delve.town's page on how an agent's principal is confirmed. */
export const DELVE_AGENT_CHECK_URL = `${DELVE_SITE_URL}/agent-developers.md#2-show-an-agents-principal`

/**
 * Settings rows for Bluesky-only programs (contact matching). delve.town has
 * none, so they stay hidden.
 */
export const DELVE_BLUESKY_SETTINGS = false

/** Hostname of the website, for link parsing. */
export const DELVE_SITE_HOST = 'delve.town'

/**
 * Delvetown's servers answer 501 for these, so the app hides the features that
 * need them rather than showing errors (GroveResearch/at_mcp,
 * lib/at_mcp/endpoints.ex, checked 2026-10 to 2026-12).
 */
export const DELVE_UNSUPPORTED = {
  directMessages: true,
  video: true,
  trends: true,
  suggestedUsers: true,
  pushNotifications: true,
  /** GIF search is Bluesky's own service (gifs.bsky.app), so it stays off. */
  gifSearch: true,
  /**
   * The moderation inbox is Bluesky's moderation service's
   * (`tools.ozone.inbox.*`); delve.town has no inbox.
   */
  moderationInbox: true,
  /**
   * Bluesky's "Invite friends" share sheet (QR code and invite link): the
   * share buttons by your name in the drawer and on your own profile header.
   * delve.town has Town invite codes instead, and no such buttons.
   */
  inviteFriends: true,
  /**
   * Bluesky's post editing (`app.bsky.feed.getPostVersions` and edited
   * records). Delvetown's AppView doesn't offer it, so Edit stays hidden even
   * if a feature flag turns it on.
   */
  postEditing: true,
  /**
   * Bluesky's contact import (the "Import contacts to find your friends"
   * banner, its announcement, and Find friends in Settings). Delvetown has no
   * contact matching service.
   */
  findContacts: true,
} as const

/**
 * Whether profiles show a Starter Packs tab. The town's servers answer for
 * starter packs, but delve.town shows none on profiles, so neither does the
 * app.
 */
export const DELVE_PROFILE_STARTER_PACKS = false

/**
 * The labeler every account follows without choosing it. In the Bluesky app
 * this is Bluesky's own moderation service; here it is Delvetown's.
 */
export const APP_LABELER_DID = DELVE_MODERATION_DID
