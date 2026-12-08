import {type Client, l} from '@atproto/lex'

import {blobToDataUri} from '#/lib/media/util'
import {com} from '#/lexicons'
import {DELVE_GROUP_HOST_AUD, DELVE_GROUP_HOST_URL} from './config'

/**
 * A group's own page in the app: its details, its discussion feed and its
 * members, read from Delvetown's group host, and posts and likes written to
 * the member's own PDS, as delve.town's group page does.
 *
 * Reads are the host's `org.atgrp.internal.*` methods, each with the member's
 * service auth for the host (`aud` its `#atgrp` service, `lxm` the method),
 * which the app already mints to list your groups. The feed comes from the
 * host's index of the group's feed space (`listSpaceRecords`), newest first.
 * Writes are `com.atproto.space.createRecord` and `deleteRecord` on the
 * member's own PDS with the session's own token. The host's `internal`
 * methods may change; every refusal keeps the error name the service gave,
 * so the screen can show it.
 */

const INTERNAL = 'org.atgrp.internal'

/** The space type of a group's discussion feed. */
export const FEED_SPACE_TYPE = 'town.delve.space.feed'

/** The record types a group's feed holds. */
export const GROUP_POST_COLLECTION = 'town.delve.feed.post'
export const GROUP_LIKE_COLLECTION = 'town.delve.feed.like'
export const GROUP_REPOST_COLLECTION = 'town.delve.feed.repost'

/*
 * The app reads Delvetown's JSON in Bluesky's names (see `./namespace`), so a
 * record type can come back either way.
 */
const POST_TYPES = new Set([GROUP_POST_COLLECTION, 'app.bsky.feed.post'])
const IMAGES_TYPES = new Set([
  'town.delve.embed.images',
  'app.bsky.embed.images',
])

/** A refusal from one of Delvetown's services, with the error name it gave. */
export class TownServiceError extends Error {
  constructor(
    readonly status: number,
    readonly error: string | undefined,
    message: string,
  ) {
    super(message)
    this.name = 'TownServiceError'
  }
}

/**
 * The XRPC error name a failed call gave (`NotAuthorized`, `AuthMissing`,
 * `InvalidToken`...), or the HTTP status, for showing on screen.
 */
export function townErrorName(e: unknown): string | undefined {
  if (e instanceof TownServiceError) return e.error ?? `HTTP ${e.status}`
  if (e && typeof e === 'object') {
    const code = (e as {error?: unknown}).error
    if (typeof code === 'string' && code) return code
    const status = (e as {status?: unknown}).status
    if (typeof status === 'number') return `HTTP ${status}`
  }
  return undefined
}

/** The message a failed call gave, if any. */
export function townErrorMessage(e: unknown): string | undefined {
  if (e instanceof Error && e.message) return e.message
  return undefined
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((s): s is string => !!str(s)) : []
}

/** The roles in a list of `{role}` references, by key. */
function roleKeys(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  for (const r of v) {
    const key = isObject(r) ? str(r.role) : str(r)
    if (key) out.push(key)
  }
  return out
}

/**
 * One GET on the group host, as the signed-in member. Mints service auth for
 * it first; the PDS refuses that for an app password, so this throws then.
 */
async function groupHostGet(
  pdsClient: Client,
  method: string,
  params: Record<string, string | undefined>,
): Promise<Response> {
  const lxm = `${INTERNAL}.${method}` as const
  const {token} = await pdsClient.call(com.atproto.server.getServiceAuth, {
    aud: DELVE_GROUP_HOST_AUD,
    lxm,
  })
  const url = new URL(`/xrpc/${lxm}`, DELVE_GROUP_HOST_URL)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value)
  }
  const res = await fetch(url.toString(), {
    headers: {authorization: `Bearer ${token}`},
  })
  if (!res.ok) {
    let body: unknown
    try {
      body = await res.json()
    } catch {}
    const error = isObject(body) ? str(body.error) : undefined
    const message = isObject(body) ? str(body.message) : undefined
    throw new TownServiceError(
      res.status,
      error,
      message ?? `The group host answered ${res.status}`,
    )
  }
  return res
}

async function groupHostJson(
  pdsClient: Client,
  method: string,
  params: Record<string, string | undefined>,
): Promise<unknown> {
  const res = await groupHostGet(pdsClient, method, params)
  return res.json()
}

/* Group details */

export type GroupRule = {rkey: string; title: string; text?: string}
export type GroupRole = {key: string; name?: string}

/** A group as its page shows it, read loosely from `getGroup`. */
export type GroupDetail = {
  did: string
  handle?: string
  displayName?: string
  description?: string
  website?: string
  /** CID of its avatar; the app shows the AppView's copy instead. */
  avatarCid?: string
  /** `open`, `approval` or `invite`, when the viewer may read it. */
  joinPolicy?: string
  /** Present only to whoever may read its members space. */
  memberCount?: number
  /** Absent when the members space is closed to the viewer. */
  rules?: GroupRule[]
  roles: GroupRole[]
  viewer: {member: boolean; roles: string[]; actions: string[]}
  /** Its discussion feed's space URI (`at:space/<group>/town.delve.space.feed/<key>`). */
  feedSpace?: string
  deactivated: boolean
}

export function parseGroupDetail(body: unknown): GroupDetail | undefined {
  if (!isObject(body) || !isObject(body.group)) return undefined
  const g = body.group
  const did = str(g.did)
  if (!did || !did.startsWith('did:')) return undefined

  const rules: GroupRule[] | undefined = Array.isArray(g.rules)
    ? g.rules.flatMap(r => {
        if (!isObject(r)) return []
        const rkey = str(r.rkey)
        const title = str(r.title)
        return rkey && title ? [{rkey, title, text: str(r.text)}] : []
      })
    : undefined

  const roles: GroupRole[] = Array.isArray(body.roles)
    ? body.roles.flatMap(r => {
        if (!isObject(r)) return []
        const key = str(r.key)
        return key ? [{key, name: str(r.name)}] : []
      })
    : []

  const viewer = isObject(g.viewer) ? g.viewer : {}

  /*
   * Its feed: the space of the feed type, the one keyed `general` first, as
   * a group is made with (at_mcp, spaces.ex `create_group`).
   */
  const feeds: string[] = []
  if (Array.isArray(body.spaces)) {
    for (const s of body.spaces) {
      if (!isObject(s) || str(s.spaceType) !== FEED_SPACE_TYPE) continue
      const uri = str(s.uri)
      if (uri && uri.startsWith(`at:space/${did}/`)) feeds.push(uri)
    }
  }
  const feedSpace =
    feeds.find(uri => uri.endsWith(`/${FEED_SPACE_TYPE}/general`)) ?? feeds[0]

  return {
    did,
    handle: str(g.handle),
    displayName: str(g.displayName),
    description: str(g.description),
    website: str(g.website),
    avatarCid: str(g.avatar),
    joinPolicy: str(g.joinPolicy),
    memberCount:
      typeof g.memberCount === 'number' && g.memberCount >= 0
        ? g.memberCount
        : undefined,
    rules,
    roles,
    viewer: {
      member: viewer.member === true,
      roles: roleKeys(viewer.roles),
      actions: strings(viewer.actions),
    },
    feedSpace,
    deactivated: g.deactivated === true,
  }
}

/** `org.atgrp.internal.getGroup`: a group, as the signed-in member sees it. */
export async function getTownGroup(
  pdsClient: Client,
  group: string,
): Promise<GroupDetail> {
  const body = await groupHostJson(pdsClient, 'getGroup', {group})
  const detail = parseGroupDetail(body)
  if (!detail) {
    throw new TownServiceError(200, 'InvalidResponse', 'Unreadable group')
  }
  return detail
}

/* Members */

export type GroupMember = {did: string; handle?: string; roles: string[]}

export function parseGroupMembers(body: unknown): {
  members: GroupMember[]
  cursor?: string
} {
  if (!isObject(body) || !Array.isArray(body.members)) return {members: []}
  const members: GroupMember[] = []
  const seen = new Set<string>()
  for (const m of body.members) {
    if (!isObject(m) || !isObject(m.actor)) continue
    const did = str(m.actor.did)
    if (!did || seen.has(did)) continue
    seen.add(did)
    members.push({did, handle: str(m.actor.handle), roles: roleKeys(m.roles)})
  }
  return {members, cursor: str(body.cursor)}
}

/** At most this many pages of members are read. */
const MAX_MEMBER_PAGES = 5

/** `org.atgrp.internal.listMembers`: the group's members and their roles. */
export async function listGroupMembers(
  pdsClient: Client,
  group: string,
): Promise<GroupMember[]> {
  const out: GroupMember[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  for (let page = 0; page < MAX_MEMBER_PAGES; page++) {
    const body = await groupHostJson(pdsClient, 'listMembers', {
      group,
      limit: '100',
      cursor,
    })
    const parsed = parseGroupMembers(body)
    for (const m of parsed.members) {
      if (seen.has(m.did)) continue
      seen.add(m.did)
      out.push(m)
    }
    if (!parsed.cursor || parsed.cursor === cursor) break
    if (parsed.members.length === 0) break
    cursor = parsed.cursor
  }
  return out
}

/* The feed */

/** A record from the host's index of a space. */
export type SpaceRecord = {
  uri: string
  cid: string
  repo: string
  value: Record<string, unknown>
  /** When the host indexed it. */
  indexedAt: string
}

export type StrongRef = {uri: string; cid: string}

export type GroupImage = {cid: string; alt: string; mimeType?: string}

export type GroupPost = {
  uri: string
  cid: string
  author: string
  text: string
  /** The record's facets, as written (mentions, links, tags). */
  facets?: unknown[]
  langs?: string[]
  /** When its author says they wrote it, or else when it was indexed. */
  createdAt: string
  reply?: {root: StrongRef; parent: StrongRef}
  images: GroupImage[]
}

export type GroupLike = {uri: string; author: string; subject: string}

export function parseSpaceRecords(body: unknown): {
  records: SpaceRecord[]
  cursor?: string
} {
  if (!isObject(body) || !Array.isArray(body.records)) return {records: []}
  const records: SpaceRecord[] = []
  for (const r of body.records) {
    if (!isObject(r) || !isObject(r.value)) continue
    const uri = str(r.uri)
    const cid = str(r.cid)
    const repo = str(r.repo)
    if (!uri || !cid || !repo) continue
    records.push({
      uri,
      cid,
      repo,
      value: r.value,
      indexedAt: str(r.createdAt) ?? '',
    })
  }
  return {records, cursor: str(body.cursor)}
}

function strongRef(v: unknown): StrongRef | undefined {
  if (!isObject(v)) return undefined
  const uri = str(v.uri)
  const cid = str(v.cid)
  return uri && cid ? {uri, cid} : undefined
}

/** A blob reference's CID, from its JSON form (`ref.$link`) or the old one. */
function blobCid(v: unknown): string | undefined {
  if (!isObject(v)) return undefined
  if (isObject(v.ref)) return str(v.ref.$link)
  return str(v.cid)
}

function validDate(v: unknown): string | undefined {
  const s = str(v)
  return s && !Number.isNaN(Date.parse(s)) ? s : undefined
}

/** A post in a group's feed, or undefined for any other record. */
export function toGroupPost(record: SpaceRecord): GroupPost | undefined {
  const v = record.value
  const type = str(v.$type)
  if (type && !POST_TYPES.has(type)) return undefined
  if (typeof v.text !== 'string') return undefined

  let reply: GroupPost['reply']
  if (isObject(v.reply)) {
    const root = strongRef(v.reply.root)
    const parent = strongRef(v.reply.parent)
    if (root && parent) reply = {root, parent}
  }

  const images: GroupImage[] = []
  const embed = isObject(v.embed) ? v.embed : undefined
  const media = embed && isObject(embed.media) ? embed.media : embed
  if (
    media &&
    IMAGES_TYPES.has(str(media.$type) ?? '') &&
    Array.isArray(media.images)
  ) {
    for (const img of media.images) {
      if (!isObject(img)) continue
      const cid = blobCid(img.image)
      if (!cid) continue
      const mimeType = isObject(img.image) ? str(img.image.mimeType) : undefined
      images.push({
        cid,
        alt: typeof img.alt === 'string' ? img.alt : '',
        mimeType,
      })
    }
  }

  return {
    uri: record.uri,
    cid: record.cid,
    author: record.repo,
    text: v.text,
    facets: Array.isArray(v.facets) ? v.facets : undefined,
    langs: strings(v.langs),
    createdAt: validDate(v.createdAt) ?? record.indexedAt,
    reply,
    images,
  }
}

/** A like in a group's feed, or undefined for any other record. */
export function toGroupLike(record: SpaceRecord): GroupLike | undefined {
  const subject = isObject(record.value.subject)
    ? str(record.value.subject.uri)
    : undefined
  if (!subject) return undefined
  return {uri: record.uri, author: record.repo, subject}
}

/**
 * `org.atgrp.internal.listSpaceRecords`: one page of a space's records of
 * one type, newest first, from the host's index.
 */
export async function listSpaceRecords(
  pdsClient: Client,
  {
    group,
    space,
    collection,
    limit = 50,
    cursor,
  }: {
    group: string
    space: string
    collection: string
    limit?: number
    cursor?: string
  },
): Promise<{records: SpaceRecord[]; cursor?: string}> {
  const body = await groupHostJson(pdsClient, 'listSpaceRecords', {
    group,
    space,
    collection,
    limit: String(limit),
    cursor,
  })
  return parseSpaceRecords(body)
}

/** One page of a group's feed: its posts, newest first. */
export async function listGroupPosts(
  pdsClient: Client,
  group: string,
  space: string,
  cursor?: string,
): Promise<{posts: GroupPost[]; cursor?: string}> {
  const page = await listSpaceRecords(pdsClient, {
    group,
    space,
    collection: GROUP_POST_COLLECTION,
    limit: 50,
    cursor,
  })
  const posts = page.records.flatMap(r => toGroupPost(r) ?? [])
  return {posts, cursor: page.cursor}
}

/** At most this many pages of likes or reposts are read, for the counts. */
const MAX_LIKE_PAGES = 3

/**
 * The likes (or, with the repost collection, the reposts) in a group's feed,
 * newest first: up to 300, for the counts. Both point at a post the same way.
 */
export async function listGroupLikes(
  pdsClient: Client,
  group: string,
  space: string,
  collection: string = GROUP_LIKE_COLLECTION,
): Promise<GroupLike[]> {
  const out: GroupLike[] = []
  let cursor: string | undefined
  for (let page = 0; page < MAX_LIKE_PAGES; page++) {
    const res = await listSpaceRecords(pdsClient, {
      group,
      space,
      collection,
      limit: 100,
      cursor,
    })
    for (const r of res.records) {
      const like = toGroupLike(r)
      if (like) out.push(like)
    }
    if (!res.cursor || res.cursor === cursor) break
    cursor = res.cursor
  }
  return out
}

/**
 * A picture in a group's feed, as a data URI. The host serves it only with
 * the member's service auth, which an image view can't send, so the app
 * fetches it and hands the view the bytes.
 */
export async function getGroupImage(
  pdsClient: Client,
  {
    group,
    space,
    repo,
    cid,
  }: {group: string; space: string; repo: string; cid: string},
): Promise<string> {
  const res = await groupHostGet(pdsClient, 'getSpaceBlob', {
    group,
    space,
    repo,
    cid,
  })
  return blobToDataUri(await res.blob())
}

/* Invitations */

export type GroupInvite = {
  group: {did: string; handle?: string; displayName?: string}
  message?: string
  createdAt?: string
}

export function parseActorInvites(body: unknown): GroupInvite[] {
  if (!isObject(body) || !Array.isArray(body.invites)) return []
  const out: GroupInvite[] = []
  const seen = new Set<string>()
  for (const inv of body.invites) {
    if (!isObject(inv) || !isObject(inv.group)) continue
    const did = str(inv.group.did)
    if (!did || !did.startsWith('did:') || seen.has(did)) continue
    seen.add(did)
    out.push({
      group: {
        did,
        handle: str(inv.group.handle),
        displayName: str(inv.group.displayName),
      },
      message: str(inv.message),
      createdAt: str(inv.createdAt),
    })
  }
  return out
}

/** `org.atgrp.internal.getActorInvites`: the member's own waiting invites. */
export async function listGroupInvites(
  pdsClient: Client,
): Promise<GroupInvite[]> {
  return parseActorInvites(
    await groupHostJson(pdsClient, 'getActorInvites', {}),
  )
}

/* Writing */

/*
 * The PDS's space writes, taken as any JSON object both ways: the app's
 * generated lexicons don't include `com.atproto.space.*`.
 */
const spaceCreateRecord = l.procedure(
  'com.atproto.space.createRecord',
  l.params(),
  l.payload('application/json', l.lexMap()),
  l.payload('application/json', l.lexMap()),
)
const spaceDeleteRecord = l.procedure(
  'com.atproto.space.deleteRecord',
  l.params(),
  l.payload('application/json', l.lexMap()),
  l.payload('application/json', l.lexMap()),
)

/** The record key at the end of a space record's URI. */
export function spaceRecordKey(uri: string): string | undefined {
  const parts = uri.split('/')
  return parts.length >= 7 ? parts[parts.length - 1] || undefined : undefined
}

/**
 * Posts to a group's feed, as `me`, on the member's own PDS (a full password
 * session; the PDS refuses an app password). With `reply`, it answers a post
 * in the same feed.
 */
export async function createGroupPost(
  pdsClient: Client,
  {
    me,
    space,
    text,
    facets,
    langs,
    reply,
  }: {
    me: string
    space: string
    text: string
    facets?: unknown[]
    langs?: string[]
    reply?: {root: StrongRef; parent: StrongRef}
  },
): Promise<StrongRef> {
  const record: Record<string, unknown> = {
    $type: GROUP_POST_COLLECTION,
    text,
    createdAt: new Date().toISOString(),
  }
  if (facets && facets.length > 0) record.facets = facets
  if (langs && langs.length > 0) record.langs = langs
  if (reply) record.reply = reply
  const out = await pdsClient.call(spaceCreateRecord, {
    space,
    repo: me,
    collection: GROUP_POST_COLLECTION,
    record,
  } as never)
  const ref = strongRef(out)
  if (!ref) throw new TownServiceError(200, 'InvalidResponse', 'No post made')
  return ref
}

/**
 * Likes a post in a group's feed, as `me`; with the repost collection, reposts
 * it in the group instead (delve.town's group repost: the same record shape).
 */
export async function likeGroupPost(
  pdsClient: Client,
  {
    me,
    space,
    subject,
    collection = GROUP_LIKE_COLLECTION,
  }: {me: string; space: string; subject: StrongRef; collection?: string},
): Promise<StrongRef> {
  const out = await pdsClient.call(spaceCreateRecord, {
    space,
    repo: me,
    collection,
    record: {
      $type: collection,
      subject,
      createdAt: new Date().toISOString(),
    },
  } as never)
  const ref = strongRef(out)
  if (!ref) throw new TownServiceError(200, 'InvalidResponse', 'No record made')
  return ref
}

/** Takes back one of `me`'s own records in a group's feed, by its URI. */
export async function deleteGroupRecord(
  pdsClient: Client,
  {
    me,
    space,
    collection,
    uri,
  }: {me: string; space: string; collection: string; uri: string},
): Promise<void> {
  const rkey = spaceRecordKey(uri)
  if (!rkey) throw new TownServiceError(400, 'InvalidRequest', 'No record key')
  await pdsClient.call(spaceDeleteRecord, {
    space,
    repo: me,
    collection,
    rkey,
  } as never)
}

/* Notification level, kept by the AppView */

export type GroupNotificationLevel = 'all' | 'mentionsAndReplies' | 'none'

const GROUP_LEVELS: ReadonlySet<string> = new Set([
  'all',
  'mentionsAndReplies',
  'none',
])

/** What a group notifies you about when you haven't chosen. */
export const DEFAULT_GROUP_NOTIFICATION_LEVEL: GroupNotificationLevel =
  'mentionsAndReplies'

const getGroupNotificationPrefs = l.query(
  'town.delve.notification.getGroupNotificationPrefs',
  l.params(),
  l.payload('application/json', l.lexMap()),
)
const putGroupNotificationPref = l.procedure(
  'town.delve.notification.putGroupNotificationPref',
  l.params(),
  l.payload('application/json', l.lexMap()),
  l.payload(),
)

export function parseGroupNotificationPrefs(
  body: unknown,
): Record<string, GroupNotificationLevel> {
  const out: Record<string, GroupNotificationLevel> = {}
  if (!isObject(body) || !Array.isArray(body.settings)) return out
  for (const s of body.settings) {
    if (!isObject(s)) continue
    const group = str(s.group)
    const level = str(s.level)
    if (group && level && GROUP_LEVELS.has(level)) {
      out[group] = level as GroupNotificationLevel
    }
  }
  return out
}

/**
 * Your notification level for each group you chose one for, by group DID,
 * from the AppView (through the session's proxied client).
 */
export async function getGroupNotificationLevels(
  appviewClient: Client,
): Promise<Record<string, GroupNotificationLevel>> {
  const body = await appviewClient.call(getGroupNotificationPrefs, {})
  return parseGroupNotificationPrefs(body)
}

/** Sets what one group notifies you about. */
export async function setGroupNotificationLevel(
  appviewClient: Client,
  group: string,
  level: GroupNotificationLevel,
): Promise<void> {
  await appviewClient.call(putGroupNotificationPref, {group, level} as never)
}
