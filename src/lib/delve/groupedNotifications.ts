/**
 * Delvetown's AppView doesn't serve `getGroupedNotifications` (it answers
 * 501), but the app's Notifications screen reads nothing else. This module
 * answers that call inside the app, from the two calls Delvetown does serve:
 * `listNotifications` for the notifications and `app.bsky.feed.getPosts` for
 * the posts they're about. The answer has the shape of
 * `lexicons/app/bsky/notification/getGroupedNotifications.json`, so the
 * screen's own hydration (`#/state/queries/notifications/grouped/hydrate`)
 * renders it unchanged.
 *
 * Groups are built from one `listNotifications` page at a time and never span
 * pages, so the page's cursor is the answer's cursor. Feed generator and
 * starter pack views come from `getFeedGenerators` and `getStarterPacks`, as
 * the likes and starter pack rows can't render without them.
 *
 * Sub-requests are made in the app's `app.bsky` names through the fetch the
 * caller passes in, which is expected to translate them for Delvetown.
 */
import {TID} from '@atproto/common-web'
import {type $Typed} from '@atproto/lex'
import {
  AtUri,
  type AtUriString,
  type DatetimeString,
  isValidTid,
} from '@atproto/syntax'

import {isInGroupedFeed} from '#/state/queries/notifications/grouped/membership'
import {type GroupedNotificationsFeed} from '#/state/queries/notifications/grouped/types'
import {type app} from '#/lexicons'

type Notification = app.bsky.notification.listNotifications.Notification
type OutputBody = app.bsky.notification.getGroupedNotifications.$OutputBody
type Group = app.bsky.notification.getGroupedNotifications.Group
type RelatedView = NonNullable<OutputBody['relatedViews']>[number]
type ProfileView = app.bsky.actor.defs.ProfileView
type ProfileViewBasic = app.bsky.actor.defs.ProfileViewBasic
type PostView = app.bsky.feed.defs.PostView
type NotFoundPost = app.bsky.feed.defs.NotFoundPost
type GeneratorView = app.bsky.feed.defs.GeneratorView
type StarterPackViewBasic = app.bsky.graph.defs.StarterPackViewBasic
type LikeGroup = app.bsky.notification.getGroupedNotifications.LikeGroup
type RepostGroup = app.bsky.notification.getGroupedNotifications.RepostGroup
type LikeViaRepostGroup =
  app.bsky.notification.getGroupedNotifications.LikeViaRepostGroup
type RepostViaRepostGroup =
  app.bsky.notification.getGroupedNotifications.RepostViaRepostGroup
type GeneratorLikeGroup =
  app.bsky.notification.getGroupedNotifications.GeneratorLikeGroup
type FollowGroup = app.bsky.notification.getGroupedNotifications.FollowGroup
type FollowBackNotification =
  app.bsky.notification.getGroupedNotifications.FollowBackNotification
type SubscribedPostGroup =
  app.bsky.notification.getGroupedNotifications.SubscribedPostGroup
type ReplyNotification =
  app.bsky.notification.getGroupedNotifications.ReplyNotification
type QuoteNotification =
  app.bsky.notification.getGroupedNotifications.QuoteNotification
type MentionNotification =
  app.bsky.notification.getGroupedNotifications.MentionNotification
type VerifiedNotification =
  app.bsky.notification.getGroupedNotifications.VerifiedNotification
type UnverifiedNotification =
  app.bsky.notification.getGroupedNotifications.UnverifiedNotification
type ContactMatchNotification =
  app.bsky.notification.getGroupedNotifications.ContactMatchNotification
type StarterPackJoinedNotification =
  app.bsky.notification.getGroupedNotifications.StarterPackJoinedNotification

/** The method this module answers, in the app's names. */
export const GROUPED_NOTIFICATIONS_METHOD =
  'app.bsky.notification.getGroupedNotifications'

const NS = GROUPED_NOTIFICATIONS_METHOD
const LIST_NOTIFICATIONS = 'app.bsky.notification.listNotifications'
const GET_POSTS = 'app.bsky.feed.getPosts'
const GET_FEED_GENERATORS = 'app.bsky.feed.getFeedGenerators'
const GET_STARTER_PACKS = 'app.bsky.graph.getStarterPacks'

const POST_COLLECTION = 'app.bsky.feed.post'
const REPOST_COLLECTION = 'app.bsky.feed.repost'
const GENERATOR_COLLECTION = 'app.bsky.feed.generator'
const STARTER_PACK_COLLECTION = 'app.bsky.graph.starterpack'

/** `getGroupedNotifications`' own limits on `limit`, from its lexicon. */
const DEFAULT_LIMIT = 30
const MAX_LIMIT = 50
/** The most notifications `listNotifications` returns at once. */
const MAX_LIST_LIMIT = 100
/** The most uris `getPosts` (and `getStarterPacks`) take at once. */
const MAX_URIS_PER_CALL = 25
/**
 * Per the lexicon, each group contributes the views of only its newest 10
 * actors. The rest are loaded by "Show more".
 */
const MAX_ACTOR_VIEWS_PER_GROUP = 10
/** The lexicon's `maxLength` for a group's `id`. */
const MAX_ID_LENGTH = 256

const FEEDS: ReadonlySet<string> = new Set<GroupedNotificationsFeed>([
  'all',
  'people-i-follow',
  'conversations',
  'followers',
  'activity',
])

/**
 * The `listNotifications` reasons filter for feeds that hold only some
 * reasons. Notifications are still checked against the feed afterwards, in
 * case the server ignores the filter.
 */
const FEED_REASONS: Partial<Record<GroupedNotificationsFeed, string[]>> = {
  followers: ['follow'],
  conversations: ['reply', 'quote', 'mention'],
  activity: ['subscribed-post'],
}

const PROFILE_VIEW_BASIC_KEYS = [
  'did',
  'handle',
  'displayName',
  'pronouns',
  'avatar',
  'associated',
  'viewer',
  'labels',
  'createdAt',
  'verification',
  'status',
  'debug',
] as const satisfies readonly (keyof ProfileViewBasic & keyof ProfileView)[]

/** The parts of a `getGroupedNotifications` request this module needs. */
export type GroupedNotificationsRequest = {
  /** The request's URL, in the app's names. */
  url: URL
  /**
   * The request's headers (Authorization, `atproto-proxy`,
   * `atproto-accept-labelers` and so on), copied onto every sub-request.
   */
  headers: Headers
  signal?: AbortSignal | null
}

type Params = {
  feed: GroupedNotificationsFeed
  limit: number
  cursor: string | undefined
}

/** A step that either worked or produced the response to return instead. */
type Loaded<T> = {ok: true; value: T} | {ok: false; response: Response}

type Xrpc = (
  method: string,
  params: Record<string, string | number | string[] | undefined>,
) => Promise<Response>

/** One `listNotifications` page, its notifications not yet checked. */
type ListPage = {
  cursor: string | undefined
  seenAt: DatetimeString | undefined
  notifications: unknown[]
}

/**
 * What one notification contributes to a group: which group it joins (`key`)
 * and the kind-specific fields the group takes from it.
 */
type Entry = {key: string; notification: Notification} & (
  | {kind: 'likeGroup' | 'repostGroup'; post: AtUriString}
  | {
      kind: 'likeViaRepostGroup' | 'repostViaRepostGroup'
      post: AtUriString
      viaRepost: AtUriString
    }
  | {kind: 'generatorLikeGroup'; generator: AtUriString}
  | {kind: 'followGroup' | 'followBackNotification'}
  | {
      kind: 'subscribedPostGroup' | 'quoteNotification' | 'mentionNotification'
      post: AtUriString
      parent: AtUriString | undefined
    }
  | {kind: 'replyNotification'; post: AtUriString; parent: AtUriString}
  | {
      kind:
        | 'verifiedNotification'
        | 'unverifiedNotification'
        | 'contactMatchNotification'
    }
  | {kind: 'starterPackJoinedNotification'; starterPack: AtUriString}
)

/** Notifications that share a group, newest first. */
type Bucket = {first: Entry; entries: Entry[]}

/**
 * Delvetown's web app gathers new posts from accounts the viewer gets
 * notified about into one row ("New posts from Mio and 1 other"), as
 * Bluesky's app did before grouped notifications: a post joins the row whose
 * newest post is less than two days newer than it, whoever wrote it.
 */
const SUBSCRIBED_POST_WINDOW_MS = 48 * 60 * 60 * 1000

/** The views a page's groups refer to, by DID or uri. */
type Needs = {
  profiles: Map<string, $Typed<ProfileViewBasic>>
  posts: Set<AtUriString>
  generators: Set<AtUriString>
  /** Starter packs, with the view when a notification carried one. */
  starterPacks: Map<AtUriString, StarterPackViewBasic | undefined>
}

/**
 * Answers a `getGroupedNotifications` request from `listNotifications` and
 * `getPosts`. Sub-requests go to the request's origin and `/xrpc/` path with
 * its headers, through `fetchXrpc`. When `listNotifications` or `getPosts`
 * comes back not OK, that response is returned unchanged, so the session
 * layer still sees an expired token and can refresh and retry. Generator and
 * starter pack lookups only end the answer that way for an expired session.
 */
export async function getGroupedNotifications(
  request: GroupedNotificationsRequest,
  fetchXrpc: typeof fetch,
): Promise<Response> {
  const params = parseParams(request.url.searchParams)
  if (!params) {
    return jsonResponse(400, {
      error: 'InvalidRequest',
      message: 'Unknown notification feed',
    })
  }
  const xrpc = createXrpc(request, fetchXrpc)

  const page = await loadPage(xrpc, params)
  if (!page.ok) return page.response

  const buckets = groupNotifications(page.value.notifications, params.feed)
  const needs: Needs = {
    profiles: new Map(),
    posts: new Set(),
    generators: new Set(),
    starterPacks: new Map(),
  }
  const groups = buckets.map(bucket => toGroup(bucket, needs))

  const relatedViews = await loadRelatedViews(xrpc, needs)
  if (!relatedViews.ok) return relatedViews.response

  const body: OutputBody = {
    cursor: page.value.cursor,
    groups,
    seenAt: page.value.seenAt,
    relatedViews: relatedViews.value,
  }
  return jsonResponse(200, body)
}

function parseParams(search: URLSearchParams): Params | undefined {
  const feed = search.get('feed') ?? 'all'
  if (!FEEDS.has(feed)) return undefined
  const limit = Number.parseInt(search.get('limit') ?? '', 10)
  return {
    feed: feed as GroupedNotificationsFeed,
    limit: Number.isFinite(limit)
      ? Math.min(MAX_LIMIT, Math.max(1, limit))
      : DEFAULT_LIMIT,
    cursor: search.get('cursor') || undefined,
  }
}

/**
 * Builds sub-requests on the original request's origin and `/xrpc/` path,
 * with its headers and abort signal.
 */
function createXrpc(
  request: GroupedNotificationsRequest,
  fetchXrpc: typeof fetch,
): Xrpc {
  const marker = '/xrpc/'
  const {origin, pathname} = request.url
  const prefix =
    origin + pathname.slice(0, pathname.indexOf(marker) + marker.length)
  return (method, params) => {
    const url = new URL(prefix + method)
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined) continue
      for (const item of Array.isArray(value) ? value : [value]) {
        url.searchParams.append(key, String(item))
      }
    }
    return fetchXrpc(url.href, {
      method: 'GET',
      headers: new Headers(request.headers),
      signal: request.signal ?? undefined,
    })
  }
}

/**
 * How many notifications to ask for first. Feeds that group can fold many
 * notifications into a few groups, and "People I follow" drops notifications
 * the server can't filter out, so they ask for more. The others hold one
 * notification per group, filtered by the server.
 */
function initialListLimit({feed, limit}: Params): number {
  switch (feed) {
    case 'all':
      return Math.min(MAX_LIST_LIMIT, limit * 4)
    case 'people-i-follow':
      return MAX_LIST_LIMIT
    default:
      return limit
  }
}

/**
 * Loads the `listNotifications` page to group: as many notifications as fill
 * `limit` groups, up to 100. A page that makes too few groups is asked for
 * again in full, and one that makes too many is asked for again with only the
 * notifications that fit. The page's cursor can't be cut short, so asking
 * again is the only way to stop at `limit` groups without skipping any.
 */
async function loadPage(xrpc: Xrpc, params: Params): Promise<Loaded<ListPage>> {
  const firstLimit = initialListLimit(params)
  let loaded = await listNotifications(xrpc, params, firstLimit)
  if (!loaded.ok) return loaded

  const first = loaded.value
  if (
    first.cursor &&
    firstLimit < MAX_LIST_LIMIT &&
    first.notifications.length >= firstLimit &&
    countGroups(first.notifications, params.feed) < params.limit
  ) {
    loaded = await listNotifications(xrpc, params, MAX_LIST_LIMIT)
    if (!loaded.ok) return loaded
  }

  const fits = fittingLength(
    loaded.value.notifications,
    params.feed,
    params.limit,
  )
  if (fits < loaded.value.notifications.length) {
    loaded = await listNotifications(xrpc, params, fits)
  }
  return loaded
}

async function listNotifications(
  xrpc: Xrpc,
  {feed, cursor}: Params,
  limit: number,
): Promise<Loaded<ListPage>> {
  const res = await xrpc(LIST_NOTIFICATIONS, {
    limit,
    cursor,
    reasons: FEED_REASONS[feed],
  })
  if (!res.ok) return {ok: false, response: res}
  const body = await readJsonObject(res)
  if (!body || !Array.isArray(body.notifications)) {
    return {ok: false, response: badUpstreamResponse(LIST_NOTIFICATIONS)}
  }
  return {
    ok: true,
    value: {
      cursor: typeof body.cursor === 'string' ? body.cursor : undefined,
      seenAt:
        typeof body.seenAt === 'string'
          ? (body.seenAt as DatetimeString)
          : undefined,
      notifications: body.notifications as unknown[],
    },
  }
}

/** How many groups a page's notifications make. */
function countGroups(notifications: unknown[], feed: GroupedNotificationsFeed) {
  return groupNotifications(notifications, feed).length
}

/**
 * How many of a page's notifications, from the newest, make at most `limit`
 * groups.
 */
function fittingLength(
  notifications: unknown[],
  feed: GroupedNotificationsFeed,
  limit: number,
): number {
  const grouper = createGrouper(feed)
  for (let i = 0; i < notifications.length; i++) {
    if (!grouper.add(notifications[i], limit)) return i
  }
  return notifications.length
}

/**
 * Groups a page's notifications, keeping the server's newest-first order.
 * Notifications that aren't in the feed, or can't be shown as any kind, are
 * left out.
 */
function groupNotifications(
  notifications: unknown[],
  feed: GroupedNotificationsFeed,
): Bucket[] {
  const grouper = createGrouper(feed)
  for (const value of notifications) grouper.add(value)
  return grouper.buckets
}

/**
 * Builds a page's groups one notification at a time, newest first. A
 * notification joins the latest group with its key, except that a new post
 * from an account the viewer gets notified about starts a new group once it's
 * two days older than that group's newest.
 */
function createGrouper(feed: GroupedNotificationsFeed) {
  const buckets: Bucket[] = []
  const latest = new Map<string, Bucket>()
  return {
    buckets,
    /**
     * Adds one notification. Returns false, and adds nothing, when it would
     * start a group past `limit`.
     */
    add(value: unknown, limit = Infinity): boolean {
      const entry = toEntry(value, feed)
      if (!entry) return true
      const bucket = latest.get(entry.key)
      if (bucket && joins(bucket, entry)) {
        bucket.entries.push(entry)
        return true
      }
      if (buckets.length >= limit) return false
      const fresh: Bucket = {first: entry, entries: [entry]}
      buckets.push(fresh)
      latest.set(entry.key, fresh)
      return true
    },
  }
}

function joins(bucket: Bucket, entry: Entry): boolean {
  if (entry.kind !== 'subscribedPostGroup') return true
  const gap =
    Date.parse(bucket.first.notification.indexedAt) -
    Date.parse(entry.notification.indexedAt)
  // An unreadable date starts a group of its own
  return Math.abs(gap) < SUBSCRIBED_POST_WINDOW_MS
}

/**
 * Works out which kind a notification shows as and which group it joins.
 * Likes and reposts group by what they're of, follows group together except
 * in the Followers feed, new posts from accounts the viewer gets notified
 * about group together, and everything else stands alone.
 */
function toEntry(
  value: unknown,
  feed: GroupedNotificationsFeed,
): Entry | undefined {
  if (!isNotification(value) || !isInGroupedFeed(feed, value)) return
  const notification = value
  const {uri, reasonSubject} = notification
  const record = asObject(notification.record)

  switch (notification.reason) {
    case 'like': {
      const subject = reasonSubject ?? refUri(record?.subject)
      const post = inCollection(subject, POST_COLLECTION)
      if (post) {
        return {key: `like|${post}`, notification, kind: 'likeGroup', post}
      }
      const generator = inCollection(subject, GENERATOR_COLLECTION)
      if (generator) {
        return {
          key: `generatorLike|${generator}`,
          notification,
          kind: 'generatorLikeGroup',
          generator,
        }
      }
      return
    }
    case 'repost': {
      const post = inCollection(
        reasonSubject ?? refUri(record?.subject),
        POST_COLLECTION,
      )
      if (!post) return
      return {key: `repost|${post}`, notification, kind: 'repostGroup', post}
    }
    case 'like-via-repost':
    case 'repost-via-repost': {
      /*
       * The record's subject is the original post and its `via` the viewer's
       * repost. `reasonSubject` is one of the two, depending on the server.
       */
      const post =
        inCollection(refUri(record?.subject), POST_COLLECTION) ??
        inCollection(reasonSubject, POST_COLLECTION)
      const viaRepost =
        inCollection(refUri(record?.via), REPOST_COLLECTION) ??
        inCollection(reasonSubject, REPOST_COLLECTION)
      if (!post || !viaRepost) return
      const kind =
        notification.reason === 'like-via-repost'
          ? 'likeViaRepostGroup'
          : 'repostViaRepostGroup'
      return {
        key: `${kind}|${post}|${viaRepost}`,
        notification,
        kind,
        post,
        viaRepost,
      }
    }
    case 'follow': {
      if (isFollowBack(notification, record)) {
        return {
          key: `followBack|${uri}`,
          notification,
          kind: 'followBackNotification',
        }
      }
      /*
       * The Followers feed lists each follower on their own. Elsewhere,
       * follows via the same starter pack group together, so a group's
       * "via <pack>" is true of everyone in it.
       */
      const key =
        feed === 'followers'
          ? `follow|${uri}`
          : `follow|${starterPackOf(notification) ?? ''}`
      return {key, notification, kind: 'followGroup'}
    }
    case 'reply': {
      const parent = inCollection(
        refUri(asObject(record?.reply)?.parent),
        POST_COLLECTION,
      )
      if (!parent) return
      return {
        key: `reply|${uri}`,
        notification,
        kind: 'replyNotification',
        post: uri,
        parent,
      }
    }
    case 'quote':
    case 'mention':
    case 'subscribed-post': {
      const kind =
        notification.reason === 'quote'
          ? 'quoteNotification'
          : notification.reason === 'mention'
            ? 'mentionNotification'
            : 'subscribedPostGroup'
      return {
        // New posts from anyone share a group, within two days (`joins`)
        key: kind === 'subscribedPostGroup' ? kind : `${kind}|${uri}`,
        notification,
        kind,
        post: uri,
        parent: inCollection(
          refUri(asObject(record?.reply)?.parent),
          POST_COLLECTION,
        ),
      }
    }
    case 'verified':
    case 'unverified':
    case 'contact-match': {
      const kind =
        notification.reason === 'verified'
          ? 'verifiedNotification'
          : notification.reason === 'unverified'
            ? 'unverifiedNotification'
            : 'contactMatchNotification'
      return {key: `${kind}|${uri}`, notification, kind}
    }
    case 'starterpack-joined': {
      const starterPack =
        inCollection(reasonSubject, STARTER_PACK_COLLECTION) ??
        starterPackOf(notification)
      if (!starterPack) return
      return {
        key: `starterPackJoined|${uri}`,
        notification,
        kind: 'starterPackJoinedNotification',
        starterPack,
      }
    }
    default:
      return
  }
}

/**
 * Whether a follow is a follow-back: the viewer already followed the author
 * when they followed. The viewer's follow record key is a TID, which holds
 * when it was made. A follow that can't be dated this way is a plain follow.
 */
function isFollowBack(
  notification: Notification,
  record: Record<string, unknown> | undefined,
): boolean {
  const following = notification.author.viewer?.following
  if (!following) return false
  let rkey: string
  try {
    rkey = new AtUri(following).rkey
  } catch {
    return false
  }
  if (!isValidTid(rkey)) return false
  const followingAtUs = TID.fromStr(rkey).timestamp()
  const followedAtMs = Date.parse(
    typeof record?.createdAt === 'string'
      ? record.createdAt
      : notification.indexedAt,
  )
  if (Number.isNaN(followedAtMs)) return false
  return followedAtMs * 1000 > followingAtUs
}

/**
 * Turns a bucket into a group in the lexicon's shape, and notes the views it
 * refers to.
 */
function toGroup({first, entries}: Bucket, needs: Needs): Group {
  const notifications = entries.map(entry => entry.notification)
  const newest = notifications[0]
  const base = {
    isRead: notifications.every(n => n.isRead),
    indexedAt: newestIndexedAt(notifications),
  }
  const single = (kind: Group['kind'], subject?: string) => ({
    ...base,
    id: groupId(first.kind, subject, newest.uri),
    count: 1,
    kind,
  })
  /*
   * A group of people counts each person once, even if they liked, unliked
   * and liked again.
   */
  const actors = uniqueByAuthor(notifications)
  const grouped = (kind: Group['kind'], subject?: string) => {
    for (const n of actors.slice(0, MAX_ACTOR_VIEWS_PER_GROUP)) {
      addProfile(needs, n.author)
    }
    return {
      ...base,
      id: groupId(first.kind, subject, newest.uri),
      count: actors.length,
      kind,
    }
  }
  const actorItems = actors.map(n => ({actor: n.author.did}))

  switch (first.kind) {
    case 'likeGroup':
    case 'repostGroup': {
      needs.posts.add(first.post)
      const kind: $Typed<LikeGroup | RepostGroup> =
        first.kind === 'likeGroup'
          ? {$type: `${NS}#likeGroup`, post: first.post, items: actorItems}
          : {$type: `${NS}#repostGroup`, post: first.post, items: actorItems}
      return grouped(kind, first.post)
    }
    case 'likeViaRepostGroup':
    case 'repostViaRepostGroup': {
      needs.posts.add(first.post)
      const fields = {
        post: first.post,
        viaRepost: first.viaRepost,
        items: actorItems,
      }
      const kind: $Typed<LikeViaRepostGroup | RepostViaRepostGroup> =
        first.kind === 'likeViaRepostGroup'
          ? {$type: `${NS}#likeViaRepostGroup`, ...fields}
          : {$type: `${NS}#repostViaRepostGroup`, ...fields}
      return grouped(kind, first.post)
    }
    case 'generatorLikeGroup': {
      needs.generators.add(first.generator)
      const kind: $Typed<GeneratorLikeGroup> = {
        $type: `${NS}#generatorLikeGroup`,
        generator: first.generator,
        items: actorItems,
      }
      return grouped(kind, first.generator)
    }
    case 'followGroup': {
      const items = actors.map(n => {
        const starterPack = addStarterPack(needs, n)
        return starterPack
          ? {actor: n.author.did, starterPack}
          : {actor: n.author.did}
      })
      const kind: $Typed<FollowGroup> = {
        $type: `${NS}#followGroup`,
        items,
      }
      return grouped(kind, items[0]?.starterPack)
    }
    case 'followBackNotification': {
      addProfile(needs, newest.author)
      const starterPack = addStarterPack(needs, newest)
      const kind: $Typed<FollowBackNotification> = starterPack
        ? {
            $type: `${NS}#followBackNotification`,
            actor: newest.author.did,
            starterPack,
          }
        : {$type: `${NS}#followBackNotification`, actor: newest.author.did}
      return single(kind)
    }
    case 'subscribedPostGroup': {
      // Every post in the group, newest first, each with its author
      const items = entries.flatMap(entry => {
        if (entry.kind !== 'subscribedPostGroup') return []
        addProfile(needs, entry.notification.author)
        needs.posts.add(entry.post)
        if (entry.parent) needs.posts.add(entry.parent)
        const item = {actor: entry.notification.author.did, post: entry.post}
        return [entry.parent ? {...item, parent: entry.parent} : item]
      })
      const kind: $Typed<SubscribedPostGroup> = {
        $type: `${NS}#subscribedPostGroup`,
        items,
      }
      return {...single(kind), count: items.length}
    }
    case 'replyNotification': {
      needs.posts.add(first.post)
      needs.posts.add(first.parent)
      const kind: $Typed<ReplyNotification> = {
        $type: `${NS}#replyNotification`,
        post: first.post,
        parent: first.parent,
      }
      return single(kind)
    }
    case 'quoteNotification':
    case 'mentionNotification': {
      needs.posts.add(first.post)
      if (first.parent) needs.posts.add(first.parent)
      const fields = first.parent
        ? {post: first.post, parent: first.parent}
        : {post: first.post}
      const kind: $Typed<QuoteNotification | MentionNotification> =
        first.kind === 'quoteNotification'
          ? {$type: `${NS}#quoteNotification`, ...fields}
          : {$type: `${NS}#mentionNotification`, ...fields}
      return single(kind)
    }
    case 'verifiedNotification':
    case 'unverifiedNotification':
    case 'contactMatchNotification': {
      addProfile(needs, newest.author)
      const kind: $Typed<
        VerifiedNotification | UnverifiedNotification | ContactMatchNotification
      > = {$type: `${NS}#${first.kind}`, actor: newest.author.did}
      return single(kind)
    }
    case 'starterPackJoinedNotification': {
      addProfile(needs, newest.author)
      if (!needs.starterPacks.get(first.starterPack)) {
        needs.starterPacks.set(
          first.starterPack,
          newest.starterPack?.uri === first.starterPack
            ? newest.starterPack
            : undefined,
        )
      }
      const kind: $Typed<StarterPackJoinedNotification> = {
        $type: `${NS}#starterPackJoinedNotification`,
        actor: newest.author.did,
        starterPack: first.starterPack,
      }
      return single(kind)
    }
  }
}

function uniqueByAuthor(notifications: Notification[]): Notification[] {
  const seen = new Set<string>()
  return notifications.filter(n => {
    if (seen.has(n.author.did)) return false
    seen.add(n.author.did)
    return true
  })
}

function newestIndexedAt(notifications: Notification[]): DatetimeString {
  let newest = notifications[0]
  for (const n of notifications) {
    if (Date.parse(n.indexedAt) > Date.parse(newest.indexedAt)) newest = n
  }
  return newest.indexedAt
}

/**
 * A group id that stays the same while the group does: its kind, what it's
 * about and its newest notification. Ids longer than the lexicon allows are
 * hashed.
 */
function groupId(kind: string, subject: string | undefined, newest: string) {
  const id = subject ? `${kind}|${subject}|${newest}` : `${kind}|${newest}`
  if (new TextEncoder().encode(id).length <= MAX_ID_LENGTH) return id
  return `${kind}|${hash(id, 1)}${hash(id, 2)}`
}

/** A 53-bit string hash (cyrb53), in base 36. Not for security. */
function hash(text: string, seed: number): string {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/**
 * Notes an author's profile as a `profileViewBasic`, keeping only that view's
 * fields of the `profileView` the notification carries.
 */
function addProfile(needs: Needs, author: ProfileView) {
  if (needs.profiles.has(author.did)) return
  const view: Record<string, unknown> = {
    $type: 'app.bsky.actor.defs#profileViewBasic',
  }
  for (const key of PROFILE_VIEW_BASIC_KEYS) {
    if (author[key] !== undefined) view[key] = author[key]
  }
  needs.profiles.set(author.did, view as $Typed<ProfileViewBasic>)
}

/**
 * Notes the starter pack a follow came via, with the view the notification
 * carries. Returns its uri.
 */
function addStarterPack(
  needs: Needs,
  notification: Notification,
): AtUriString | undefined {
  const uri = starterPackOf(notification)
  if (uri && !needs.starterPacks.get(uri)) {
    needs.starterPacks.set(uri, notification.starterPack)
  }
  return uri
}

function starterPackOf(notification: Notification): AtUriString | undefined {
  return inCollection(notification.starterPack?.uri, STARTER_PACK_COLLECTION)
}

/**
 * Loads the views a page's groups refer to. Posts that `getPosts` doesn't
 * return become `#notFoundPost`s. Generators and starter packs are extras:
 * when they can't be loaded for any reason but an expired session, the
 * groups that need them are left for hydration to drop.
 */
async function loadRelatedViews(
  xrpc: Xrpc,
  needs: Needs,
): Promise<Loaded<RelatedView[]>> {
  const packsToLoad = [...needs.starterPacks]
    .filter(([_uri, view]) => !view)
    .map(([uri]) => uri)
  const [posts, generators, starterPacks] = await Promise.all([
    loadViews(xrpc, GET_POSTS, 'uris', 'posts', [...needs.posts], true),
    loadViews(
      xrpc,
      GET_FEED_GENERATORS,
      'feeds',
      'feeds',
      [...needs.generators],
      false,
    ),
    loadViews(
      xrpc,
      GET_STARTER_PACKS,
      'uris',
      'starterPacks',
      packsToLoad,
      false,
    ),
  ])
  if (!posts.ok) return posts
  if (!generators.ok) return generators
  if (!starterPacks.ok) return starterPacks

  const views: RelatedView[] = [...needs.profiles.values()]
  for (const uri of needs.posts) {
    const post = posts.value.get(uri)
    if (post) {
      views.push({...(post as PostView), $type: 'app.bsky.feed.defs#postView'})
    } else {
      const notFound: $Typed<NotFoundPost> = {
        $type: 'app.bsky.feed.defs#notFoundPost',
        uri,
        notFound: true,
      }
      views.push(notFound)
    }
  }
  for (const uri of needs.generators) {
    const generator = generators.value.get(uri)
    if (generator) {
      views.push({
        ...(generator as GeneratorView),
        $type: 'app.bsky.feed.defs#generatorView',
      })
    }
  }
  for (const [uri, carried] of needs.starterPacks) {
    const starterPack = carried ?? starterPacks.value.get(uri)
    if (starterPack) {
      views.push({
        ...(starterPack as StarterPackViewBasic),
        $type: 'app.bsky.graph.defs#starterPackViewBasic',
      })
    }
  }
  return {ok: true, value: views}
}

/**
 * Loads views by uri, `MAX_URIS_PER_CALL` at a time, keyed by uri. A failed
 * call ends the whole answer when the views are `required` or the session
 * has expired, and is otherwise skipped.
 */
async function loadViews(
  xrpc: Xrpc,
  method: string,
  param: string,
  key: string,
  uris: string[],
  required: boolean,
): Promise<Loaded<Map<string, Record<string, unknown>>>> {
  const chunks: string[][] = []
  for (let i = 0; i < uris.length; i += MAX_URIS_PER_CALL) {
    chunks.push(uris.slice(i, i + MAX_URIS_PER_CALL))
  }
  const responses = await Promise.all(
    chunks.map(chunk => xrpc(method, {[param]: chunk})),
  )
  const views = new Map<string, Record<string, unknown>>()
  for (const res of responses) {
    if (!res.ok) {
      if (required || (await isSessionError(res))) {
        return {ok: false, response: res}
      }
      continue
    }
    const body = await readJsonObject(res)
    const list = body?.[key]
    if (!Array.isArray(list)) {
      if (required) return {ok: false, response: badUpstreamResponse(method)}
      continue
    }
    for (const item of list as unknown[]) {
      const view = asObject(item)
      if (typeof view?.uri === 'string') views.set(view.uri, view)
    }
  }
  return {ok: true, value: views}
}

/**
 * Whether a failed response is the kind the session layer refreshes the
 * token for and retries: a 401, or a 400 `ExpiredToken`.
 */
async function isSessionError(res: Response): Promise<boolean> {
  if (res.status === 401) return true
  if (res.status !== 400) return false
  const body = await readJsonObject(res.clone())
  return body?.error === 'ExpiredToken'
}

function isNotification(value: unknown): value is Notification {
  const obj = asObject(value)
  const author = asObject(obj?.author)
  return (
    typeof obj?.uri === 'string' &&
    obj.uri.startsWith('at://') &&
    typeof obj.reason === 'string' &&
    typeof obj.indexedAt === 'string' &&
    typeof obj.isRead === 'boolean' &&
    typeof author?.did === 'string' &&
    typeof author.handle === 'string'
  )
}

/** The uri of a strong ref (`{uri, cid}`), if it is one. */
function refUri(value: unknown): string | undefined {
  const uri = asObject(value)?.uri
  return typeof uri === 'string' ? uri : undefined
}

/** The at-uri, if it names a record in `collection`. */
function inCollection(
  uri: string | undefined,
  collection: string,
): AtUriString | undefined {
  if (!uri?.startsWith('at://')) return undefined
  try {
    return new AtUri(uri).collection === collection
      ? (uri as AtUriString)
      : undefined
  } catch {
    return undefined
  }
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

async function readJsonObject(
  res: Response,
): Promise<Record<string, unknown> | undefined> {
  try {
    const body: unknown = await res.json()
    return asObject(body)
  } catch {
    return undefined
  }
}

function badUpstreamResponse(method: string): Response {
  return jsonResponse(502, {
    error: 'UpstreamFailure',
    message: `Unexpected response from ${method}`,
  })
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {'content-type': 'application/json'},
  })
}
