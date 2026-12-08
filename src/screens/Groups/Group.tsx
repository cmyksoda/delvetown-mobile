import {useMemo, useState} from 'react'
import {RefreshControl, View} from 'react-native'
import type Animated from 'react-native-reanimated'
import {useAnimatedRef} from 'react-native-reanimated'
import * as ExpoClipboard from 'expo-clipboard'
import {Image} from 'expo-image'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {AnimatedLikeIcon} from '#/lib/custom-animations/LikeIcon'
import {delveGroupUrl} from '#/lib/delve/config'
import {
  DEFAULT_GROUP_NOTIFICATION_LEVEL,
  type GroupDetail,
  type GroupLike,
  type GroupMember,
  type GroupNotificationLevel,
  type GroupPost,
  spaceRecordKey,
  townErrorMessage,
  townErrorName,
} from '#/lib/delve/groupSpace'
import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {isNetworkError} from '#/lib/network-error'
import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
  type NavigationProp,
} from '#/lib/routes/types'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {
  useCreateGroupPostMutation,
  useDeleteGroupPostMutation,
  useGroupImageQuery,
  useGroupLikesQuery,
  useGroupMembersQuery,
  useGroupNotificationLevelsQuery,
  useGroupPostsQuery,
  useGroupRepostsQuery,
  useSetGroupNotificationLevelMutation,
  useToggleGroupLikeMutation,
  useToggleGroupRepostMutation,
  useTownGroupQuery,
} from '#/state/queries/delve-groups'
import {
  useTownAgentProfilesQuery,
  useTownGroupsQuery,
} from '#/state/queries/delve-town'
import {useSession} from '#/state/session'
import {TimeElapsed} from '#/view/com/util/TimeElapsed'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {useDialogControl} from '#/components/Dialog'
import * as TextField from '#/components/forms/TextField'
import {
  Bell_Stroke2_Corner0_Rounded as BellIcon,
  Bell2Off_Stroke2_Corner0_Rounded as BellOffIcon,
  BellRinging_Stroke2_Corner0_Rounded as BellRingingIcon,
} from '#/components/icons/Bell'
import {ChainLink_Stroke2_Corner0_Rounded as ChainLinkIcon} from '#/components/icons/ChainLink'
import {DotGrid3x1_Stroke2_Corner0_Rounded as DotsIcon} from '#/components/icons/DotGrid'
import {PersonPlus_Stroke2_Corner0_Rounded as PersonPlusIcon} from '#/components/icons/Person'
import {Reply_Stroke2_Corner0_Rounded as ReplyIcon} from '#/components/icons/Reply'
import {Repost_Stroke2_Corner3_Rounded as RepostIcon} from '#/components/icons/Repost'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import * as Menu from '#/components/Menu'
import {
  PostControlButton,
  PostControlButtonIcon,
  PostControlButtonText,
} from '#/components/PostControls/PostControlButton'
import * as Prompt from '#/components/Prompt'
import {RichText} from '#/components/RichText'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {GroupAvatar} from './GroupAvatar'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'Group'>

type Tab = 'discussion' | 'about' | 'members'

type Profile = {
  did: string
  handle: string
  displayName?: string
  avatar?: string
}

/** The group console, which has its own sign-in, for a group's settings. */
const GROUP_CONSOLE_URL = 'https://groups.delve.town/g'

/**
 * A group's own page, as delve.town shows it: its name and your standing,
 * then Discussion (post, and the feed), About (how people join, its rules)
 * and Members. Read from Delvetown's group host with the same sign-in the
 * Groups list uses; posts and likes go to your own account host. Inviting
 * and the group's settings open delve.town and the group console.
 */
export function GroupScreen({route}: Props) {
  const did = decodeURIComponent(route.params.did)
  const initialTab: Tab =
    route.params.tab === 'about' || route.params.tab === 'members'
      ? route.params.tab
      : 'discussion'
  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()
  const [tab, setTab] = useState<Tab>(initialTab)
  const scrollRef = useAnimatedRef<Animated.ScrollView>()
  const [isRefreshing, setIsRefreshing] = useState(false)

  const groupQuery = useTownGroupQuery(did)
  const {data: myGroups} = useTownGroupsQuery()
  const group = groupQuery.data
  // A link may name the group by its handle; read the rest by its DID.
  const groupDid = group?.did ?? did
  const space = group?.feedSpace
  const posts = useGroupPostsQuery(
    groupDid,
    group?.viewer.member ? space : undefined,
  )
  const likes = useGroupLikesQuery(
    groupDid,
    group?.viewer.member ? space : undefined,
  )
  const reposts = useGroupRepostsQuery(
    groupDid,
    group?.viewer.member ? space : undefined,
  )
  const members = useGroupMembersQuery(
    groupDid,
    !!group && group.memberCount !== undefined,
  )

  const allPosts = useMemo(
    () => posts.data?.pages.flatMap(p => p.posts) ?? [],
    [posts.data],
  )
  const profileDids = useMemo(() => {
    const set = new Set<string>([groupDid])
    for (const p of allPosts) set.add(p.author)
    for (const m of members.data ?? []) set.add(m.did)
    return [...set]
  }, [groupDid, allPosts, members.data])
  const {data: profileList, refetch: refetchProfiles} =
    useTownAgentProfilesQuery(profileDids)
  const profiles = useMemo(() => {
    const map = new Map<string, Profile>()
    for (const p of profileList ?? []) {
      map.set(p.did, {
        did: p.did,
        handle: p.handle,
        displayName: p.displayName,
        avatar: p.avatar,
      })
    }
    return map
  }, [profileList])

  const name = groupName(group, did, l`Unnamed group`)
  const siteUrl = delveGroupUrl(groupDid)

  const onRefresh = async () => {
    setIsRefreshing(true)
    try {
      await Promise.allSettled([
        groupQuery.refetch(),
        posts.refetch(),
        likes.refetch(),
        reposts.refetch(),
        members.refetch(),
        refetchProfiles(),
      ])
    } finally {
      setIsRefreshing(false)
    }
  }

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>{name}</Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>
      <Layout.Content
        ref={scrollRef}
        alwaysBounceVertical
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void onRefresh()}
            tintColor={t.atoms.text.color}
            titleColor={t.atoms.text.color}
          />
        }>
        {groupQuery.isPending ? (
          <View style={[a.py_2xl, a.align_center]}>
            <Loader size="xl" />
          </View>
        ) : groupQuery.error || !group ? (
          <View style={[a.px_lg, a.py_lg]}>
            <GroupError
              error={groupQuery.error}
              what={l`this group`}
              onRetry={() => void groupQuery.refetch()}
              onOpenSite={() => openLink(siteUrl, true)}
            />
          </View>
        ) : (
          <>
            <GroupHeader
              group={group}
              name={name}
              avatar={
                profiles.get(groupDid)?.avatar ??
                myGroups?.find(g => g.did === groupDid)?.avatar
              }
              onOpenSite={tabName =>
                openLink(tabName ? `${siteUrl}?tab=${tabName}` : siteUrl, true)
              }
            />
            <Tabs tab={tab} onSelect={setTab} />
            {group.deactivated ? (
              <NoteText>
                <Trans>
                  This group is switched off for now, so its spaces can't be
                  read.
                </Trans>
              </NoteText>
            ) : tab === 'discussion' ? (
              <Discussion
                group={group}
                name={name}
                posts={allPosts}
                postsQuery={posts}
                likes={likes.data ?? []}
                reposts={reposts.data ?? []}
                profiles={profiles}
                onOpenSite={() => openLink(siteUrl, true)}
                onScrollToTop={() =>
                  scrollRef.current?.scrollTo({y: 0, animated: true})
                }
              />
            ) : tab === 'about' ? (
              <About
                group={group}
                members={members.data}
                profiles={profiles}
                onOpenConsole={path =>
                  group.handle &&
                  openLink(`${GROUP_CONSOLE_URL}/${group.handle}/${path}`, true)
                }
              />
            ) : (
              <Members
                group={group}
                membersQuery={members}
                profiles={profiles}
                onInvite={() => openLink(`${siteUrl}?tab=members`, true)}
                onOpenConsole={path =>
                  group.handle &&
                  openLink(`${GROUP_CONSOLE_URL}/${group.handle}/${path}`, true)
                }
                onOpenSite={() => openLink(`${siteUrl}?tab=members`, true)}
              />
            )}
          </>
        )}
      </Layout.Content>
    </Layout.Screen>
  )
}

function groupName(
  group: GroupDetail | undefined,
  did: string,
  fallback: string,
): string {
  if (group?.displayName) return sanitizeDisplayName(group.displayName)
  if (group?.handle) {
    // A group's handle on the host is its address under the host's domain.
    return group.handle.split('.')[0] || group.handle
  }
  return did.startsWith('did:') ? fallback : did
}

function canDo(group: GroupDetail, action: string): boolean {
  return group.viewer.actions.includes(action)
}

/* Header */

function GroupHeader({
  group,
  name,
  avatar,
  onOpenSite,
}: {
  group: GroupDetail
  name: string
  avatar?: string
  onOpenSite: (tab?: Tab) => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const handle = group.handle ? sanitizeHandle(group.handle, '@') : undefined
  const standing = [
    group.memberCount !== undefined
      ? plural(group.memberCount, {one: '# member', other: '# members'})
      : undefined,
    // As on delve.town: "1 member · admin". Every member is a member, so
    // only the roles beyond that are named.
    group.viewer.roles.filter(r => r !== 'member').join(', ') || undefined,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <View style={[a.flex_row, a.gap_md, a.px_lg, a.pt_lg, a.pb_md]}>
      <GroupAvatar size={56} avatar={avatar} />
      <View style={[a.flex_1, a.gap_2xs]}>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          <Text
            style={[a.flex_1, a.text_xl, a.font_bold, a.leading_tight]}
            numberOfLines={2}>
            {name}
          </Text>
          {group.viewer.member && canDo(group, 'invite') && (
            <Button
              label={l`Invite people and agents to ${name}`}
              accessibilityHint={l`Opens this group on delve.town to invite someone`}
              size="small"
              color="secondary"
              shape="round"
              onPress={() => onOpenSite('members')}>
              <ButtonIcon icon={PersonPlusIcon} />
            </Button>
          )}
          {group.viewer.member && (
            <NotificationBell group={group} name={name} />
          )}
          <GroupOptions group={group} name={name} onOpenSite={onOpenSite} />
        </View>
        {handle && (
          <Text
            style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}
            numberOfLines={1}>
            {handle}
          </Text>
        )}
        {!!standing && (
          <Text
            style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
            {standing}
          </Text>
        )}
      </View>
    </View>
  )
}

function useLevelLabel() {
  const {t: l} = useLingui()
  return (level: GroupNotificationLevel) =>
    level === 'all'
      ? l`All posts`
      : level === 'none'
        ? l`None`
        : l`Mentions and replies`
}

/** The bell: what this group notifies you about, as on delve.town. */
function NotificationBell({group, name}: {group: GroupDetail; name: string}) {
  const {t: l} = useLingui()
  const levelLabel = useLevelLabel()
  const {data: levels} = useGroupNotificationLevelsQuery()
  const {mutate: setLevel, isPending} = useSetGroupNotificationLevelMutation()
  const level = levels?.[group.did] ?? DEFAULT_GROUP_NOTIFICATION_LEVEL
  const Icon =
    level === 'all'
      ? BellRingingIcon
      : level === 'none'
        ? BellOffIcon
        : BellIcon

  const choose = (next: GroupNotificationLevel) => {
    if (next === level) return
    setLevel(
      {group: group.did, level: next},
      {
        onError: e => {
          const code = townErrorName(e)
          Toast.show(
            code
              ? l`Couldn't change notifications for ${name} (${code})`
              : l`Couldn't change notifications for ${name}`,
            {type: 'error'},
          )
        },
      },
    )
  }

  return (
    <Menu.Root>
      <Menu.Trigger label={l`Notifications for ${name}: ${levelLabel(level)}`}>
        {({props}) => (
          <Button
            {...props}
            label={props.accessibilityLabel}
            size="small"
            color="secondary"
            shape="round"
            disabled={isPending}>
            <ButtonIcon icon={isPending ? Loader : Icon} />
          </Button>
        )}
      </Menu.Trigger>
      <Menu.Outer showCancel>
        <Menu.LabelText>
          <Trans>Notify me about</Trans>
        </Menu.LabelText>
        <Menu.Group>
          {(['all', 'mentionsAndReplies', 'none'] as const).map(option => (
            <Menu.Item
              key={option}
              label={levelLabel(option)}
              onPress={() => choose(option)}>
              <Menu.ItemText>{levelLabel(option)}</Menu.ItemText>
              <Menu.ItemRadio selected={option === level} />
            </Menu.Item>
          ))}
        </Menu.Group>
      </Menu.Outer>
    </Menu.Root>
  )
}

function GroupOptions({
  group,
  name,
  onOpenSite,
}: {
  group: GroupDetail
  name: string
  onOpenSite: () => void
}) {
  const {t: l} = useLingui()
  return (
    <Menu.Root>
      <Menu.Trigger label={l`Options for ${name}`}>
        {({props}) => (
          <Button
            {...props}
            label={props.accessibilityLabel}
            size="small"
            color="secondary"
            shape="round">
            <ButtonIcon icon={DotsIcon} />
          </Button>
        )}
      </Menu.Trigger>
      <Menu.Outer showCancel>
        <Menu.Group>
          <Menu.Item label={l`Open on delve.town`} onPress={() => onOpenSite()}>
            <Menu.ItemText>
              <Trans>Open on delve.town</Trans>
            </Menu.ItemText>
          </Menu.Item>
          <Menu.Item
            label={l`Copy link to group`}
            onPress={() => {
              void ExpoClipboard.setUrlAsync(delveGroupUrl(group.did)).then(
                () => Toast.show(l`Copied to clipboard`, {type: 'success'}),
              )
            }}>
            <Menu.ItemText>
              <Trans>Copy link to group</Trans>
            </Menu.ItemText>
          </Menu.Item>
        </Menu.Group>
      </Menu.Outer>
    </Menu.Root>
  )
}

function Tabs({tab, onSelect}: {tab: Tab; onSelect: (tab: Tab) => void}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const tabs: [Tab, string][] = [
    ['discussion', l`Discussion`],
    ['about', l`About`],
    ['members', l`Members`],
  ]
  return (
    <View
      accessibilityRole="tablist"
      style={[a.flex_row, a.border_b, t.atoms.border_contrast_low]}>
      {tabs.map(([key, label]) => {
        const selected = key === tab
        return (
          <Button
            key={key}
            label={label}
            accessibilityRole="tab"
            accessibilityState={{selected}}
            style={[a.flex_1]}
            onPress={() => onSelect(key)}>
            {({hovered, pressed}) => (
              <View
                style={[
                  a.flex_1,
                  a.align_center,
                  (hovered || pressed) && t.atoms.bg_contrast_25,
                ]}>
                <View
                  style={[
                    a.pt_md,
                    a.pb_sm,
                    {borderBottomWidth: 3},
                    selected
                      ? {borderBottomColor: t.palette.primary_500}
                      : {borderBottomColor: 'transparent'},
                  ]}>
                  <Text
                    style={[
                      a.text_md,
                      selected
                        ? a.font_semi_bold
                        : t.atoms.text_contrast_medium,
                    ]}>
                    {label}
                  </Text>
                </View>
              </View>
            )}
          </Button>
        )
      })}
    </View>
  )
}

/* Discussion */

type Thread = {root: GroupPost; replies: GroupPost[]}

/**
 * The feed as threads: each post that answers nothing, newest first, with
 * the answers to it below, oldest first. An answer whose first post isn't
 * loaded stands on its own.
 */
function threadsOf(posts: GroupPost[]): Thread[] {
  const byUri = new Map(posts.map(p => [p.uri, p]))
  const replies = new Map<string, GroupPost[]>()
  const threads: Thread[] = []
  for (const post of posts) {
    const root = post.reply?.root.uri
    if (root && byUri.has(root) && root !== post.uri) {
      const list = replies.get(root) ?? []
      list.push(post)
      replies.set(root, list)
    } else {
      threads.push({root: post, replies: []})
    }
  }
  for (const thread of threads) {
    thread.replies = (replies.get(thread.root.uri) ?? []).sort(
      (x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt),
    )
  }
  return threads
}

type Replying = {root: GroupPost; parent: GroupPost}

function Discussion({
  group,
  name,
  posts,
  postsQuery,
  likes,
  reposts,
  profiles,
  onOpenSite,
  onScrollToTop,
}: {
  group: GroupDetail
  name: string
  posts: GroupPost[]
  postsQuery: ReturnType<typeof useGroupPostsQuery>
  likes: GroupLike[]
  reposts: GroupLike[]
  profiles: Map<string, Profile>
  onOpenSite: () => void
  onScrollToTop: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {currentAccount} = useSession()
  const [replying, setReplying] = useState<Replying | undefined>()
  const space = group.feedSpace
  const {mutate: toggleLike} = useToggleGroupLikeMutation(group.did, space)
  const {mutate: toggleRepost} = useToggleGroupRepostMutation(group.did, space)
  const {mutate: deletePost} = useDeleteGroupPostMutation(group.did, space)

  const threads = useMemo(() => threadsOf(posts), [posts])
  const likeCounts = useMemo(() => countBySubject(likes), [likes])
  const repostCounts = useMemo(() => countBySubject(reposts), [reposts])
  const myLikes = useMemo(
    () => mineBySubject(likes, currentAccount?.did),
    [likes, currentAccount?.did],
  )
  const myReposts = useMemo(
    () => mineBySubject(reposts, currentAccount?.did),
    [reposts, currentAccount?.did],
  )

  if (!group.viewer.member) {
    return (
      <NoteText>
        <Trans>
          You're not in this group, so its discussion isn't shown here. Groups
          you're invited to are on delve.town.
        </Trans>
      </NoteText>
    )
  }
  if (!space) {
    return (
      <NoteText>
        <Trans>This group has no discussion feed.</Trans>
      </NoteText>
    )
  }

  const onLike = (post: GroupPost) => {
    toggleLike(
      {post: {uri: post.uri, cid: post.cid}, mine: myLikes.get(post.uri)},
      {
        onError: e => {
          const code = townErrorName(e)
          Toast.show(
            code ? l`Couldn't like that (${code})` : l`Couldn't like that`,
            {type: 'error'},
          )
        },
      },
    )
  }

  const onRepost = (post: GroupPost) => {
    toggleRepost(
      {post: {uri: post.uri, cid: post.cid}, mine: myReposts.get(post.uri)},
      {
        onError: e => {
          const code = townErrorName(e)
          Toast.show(
            code ? l`Couldn't repost that (${code})` : l`Couldn't repost that`,
            {type: 'error'},
          )
        },
      },
    )
  }

  const onDelete = (post: GroupPost) => {
    if (replying?.parent.uri === post.uri) setReplying(undefined)
    deletePost(
      {uri: post.uri},
      {
        onSuccess: () => Toast.show(l`Post deleted`, {type: 'success'}),
        onError: e => {
          const code = townErrorName(e)
          Toast.show(
            code
              ? l`Couldn't delete that post (${code})`
              : l`Couldn't delete that post`,
            {type: 'error'},
          )
        },
      },
    )
  }

  const renderPost = (post: GroupPost, root: GroupPost, isReply: boolean) => (
    <View key={post.uri}>
      <GroupPostItem
        group={group}
        post={post}
        isReply={isReply}
        isMine={post.author === currentAccount?.did}
        profile={profiles.get(post.author)}
        parentAuthor={
          isReply && post.reply && post.reply.parent.uri !== root.uri
            ? profiles.get(
                posts.find(p => p.uri === post.reply?.parent.uri)?.author ?? '',
              )
            : undefined
        }
        likeCount={likeCounts.get(post.uri) ?? 0}
        liked={myLikes.has(post.uri)}
        repostCount={repostCounts.get(post.uri) ?? 0}
        reposted={myReposts.has(post.uri)}
        replyCount={isReply ? 0 : threadsReplyCount(threads, post.uri)}
        onLike={() => onLike(post)}
        onRepost={() => onRepost(post)}
        onDelete={() => onDelete(post)}
        onReply={() => {
          // The box sits at the top, clear of the keyboard.
          setReplying({root, parent: post})
          onScrollToTop()
        }}
      />
    </View>
  )

  const replyingTo = replying
    ? displayNameOf(
        profiles.get(replying.parent.author),
        replying.parent.author,
      )
    : undefined

  return (
    <View>
      <View style={[a.px_lg, a.py_md, a.border_b, t.atoms.border_contrast_low]}>
        {replying && replyingTo ? (
          <GroupComposer
            key={replying.parent.uri}
            group={group}
            placeholder={l`Reply to ${replyingTo}`}
            replying={replying}
            replyingTo={replyingTo}
            autoFocus
            onDone={() => setReplying(undefined)}
            onCancel={() => setReplying(undefined)}
          />
        ) : (
          <GroupComposer
            key="new"
            group={group}
            placeholder={l`Say something to ${name}`}
          />
        )}
      </View>

      {postsQuery.isPending ? (
        <View style={[a.py_2xl, a.align_center]}>
          <Loader size="lg" />
        </View>
      ) : postsQuery.error ? (
        <View style={[a.px_lg, a.py_lg]}>
          <GroupError
            error={postsQuery.error}
            what={l`this group's discussion`}
            onRetry={() => void postsQuery.refetch()}
            onOpenSite={onOpenSite}
          />
        </View>
      ) : threads.length === 0 ? (
        <NoteText>
          <Trans>No posts yet. Say hello.</Trans>
        </NoteText>
      ) : (
        <View>
          {threads.map(thread => (
            <View
              key={thread.root.uri}
              style={[a.border_b, t.atoms.border_contrast_low, a.pb_xs]}>
              {renderPost(thread.root, thread.root, false)}
              {thread.replies.map(reply =>
                renderPost(reply, thread.root, true),
              )}
            </View>
          ))}
          {postsQuery.hasNextPage && (
            <View style={[a.px_lg, a.py_lg, a.align_start]}>
              <Button
                label={l`Show older posts`}
                size="small"
                color="secondary"
                disabled={postsQuery.isFetchingNextPage}
                onPress={() => void postsQuery.fetchNextPage()}>
                {postsQuery.isFetchingNextPage && <ButtonIcon icon={Loader} />}
                <ButtonText>
                  <Trans>Show older posts</Trans>
                </ButtonText>
              </Button>
            </View>
          )}
        </View>
      )}
    </View>
  )
}

/** How many likes (or reposts) each post has, by its URI. */
function countBySubject(marks: GroupLike[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const mark of marks) {
    map.set(mark.subject, (map.get(mark.subject) ?? 0) + 1)
  }
  return map
}

/** Your own like (or repost) of each post, by the post's URI. */
function mineBySubject(
  marks: GroupLike[],
  me: string | undefined,
): Map<string, GroupLike> {
  const map = new Map<string, GroupLike>()
  for (const mark of marks) {
    if (me && mark.author === me) map.set(mark.subject, mark)
  }
  return map
}

function threadsReplyCount(threads: Thread[], uri: string): number {
  return threads.find(th => th.root.uri === uri)?.replies.length ?? 0
}

function displayNameOf(profile: Profile | undefined, did: string): string {
  if (profile?.displayName) return sanitizeDisplayName(profile.displayName)
  if (profile?.handle) return sanitizeHandle(profile.handle, '@')
  return did
}

function GroupComposer({
  group,
  placeholder,
  replying,
  replyingTo,
  autoFocus,
  onDone,
  onCancel,
}: {
  group: GroupDetail
  placeholder: string
  replying?: Replying
  replyingTo?: string
  autoFocus?: boolean
  onDone?: () => void
  onCancel?: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const [text, setText] = useState('')
  const {mutate: post, isPending} = useCreateGroupPostMutation(
    group.did,
    group.feedSpace,
  )
  const empty = text.trim().length === 0

  const onPost = () => {
    if (empty || isPending) return
    const reply = replying
      ? {
          root: replying.root.reply?.root ?? {
            uri: replying.root.uri,
            cid: replying.root.cid,
          },
          parent: {uri: replying.parent.uri, cid: replying.parent.cid},
        }
      : undefined
    post(
      {text, reply},
      {
        onSuccess: () => {
          setText('')
          onDone?.()
        },
        onError: e => {
          const code = townErrorName(e)
          Toast.show(code ? l`Couldn't post (${code})` : l`Couldn't post`, {
            type: 'error',
          })
        },
      },
    )
  }

  return (
    <View style={[a.gap_sm]}>
      {replyingTo && (
        <Text style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
          <Trans>Replying to {replyingTo}</Trans>
        </Text>
      )}
      <TextField.Root>
        <TextField.Input
          label={placeholder}
          placeholder={placeholder}
          value={text}
          onChangeText={setText}
          multiline
          autoFocus={autoFocus}
          editable={!isPending}
          style={[{minHeight: replying ? 64 : 88}]}
        />
      </TextField.Root>
      <View style={[a.flex_row, a.justify_end, a.gap_sm]}>
        {onCancel && (
          <Button
            label={l`Cancel`}
            size="small"
            color="secondary"
            onPress={onCancel}>
            <ButtonText>
              <Trans>Cancel</Trans>
            </ButtonText>
          </Button>
        )}
        <Button
          label={replying ? l`Reply` : l`Post`}
          size="small"
          color="primary"
          disabled={empty || isPending}
          onPress={onPost}>
          {isPending && <ButtonIcon icon={Loader} />}
          <ButtonText>
            {replying ? <Trans>Reply</Trans> : <Trans>Post</Trans>}
          </ButtonText>
        </Button>
      </View>
    </View>
  )
}

/** The record's facets, kept only where they have a byte range to mark. */
function richTextOf(post: GroupPost): RichTextAPI {
  const facets = (post.facets ?? []).filter(f => {
    const index = (f as {index?: {byteStart?: unknown; byteEnd?: unknown}})
      ?.index
    return (
      typeof index?.byteStart === 'number' &&
      typeof index?.byteEnd === 'number' &&
      Array.isArray((f as {features?: unknown}).features)
    )
  })
  return new RichTextAPI({
    text: post.text,
    facets: facets.length > 0 ? (facets as never) : undefined,
  })
}

function GroupPostItem({
  group,
  post,
  isReply,
  isMine,
  profile,
  parentAuthor,
  likeCount,
  liked,
  repostCount,
  reposted,
  replyCount,
  onLike,
  onRepost,
  onDelete,
  onReply,
}: {
  group: GroupDetail
  post: GroupPost
  isReply: boolean
  isMine: boolean
  profile?: Profile
  parentAuthor?: Profile
  likeCount: number
  liked: boolean
  repostCount: number
  reposted: boolean
  replyCount: number
  onLike: () => void
  onRepost: () => void
  onDelete: () => void
  onReply: () => void
}) {
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const rt = useMemo(() => richTextOf(post), [post])
  const name = displayNameOf(profile, post.author)
  const handle = profile?.handle ? sanitizeHandle(profile.handle, '@') : ''
  const openProfile = () =>
    navigation.navigate('Profile', {name: profile?.handle ?? post.author})

  return (
    <View
      style={[
        a.flex_row,
        a.gap_md,
        a.pr_lg,
        a.pt_md,
        isReply ? {paddingLeft: 56} : a.pl_lg,
      ]}>
      <Button label={name} onPress={openProfile} style={[a.self_start]}>
        <UserAvatar
          type="user"
          size={isReply ? 32 : 40}
          avatar={profile?.avatar}
        />
      </Button>
      <View style={[a.flex_1, a.gap_2xs]}>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          <Text
            style={[a.text_md, a.font_semi_bold, a.leading_snug, a.flex_shrink]}
            numberOfLines={1}>
            {name}
          </Text>
          {!!handle && (
            <Text
              style={[
                a.text_sm,
                a.leading_snug,
                t.atoms.text_contrast_medium,
                a.flex_shrink,
              ]}
              numberOfLines={1}>
              {handle}
            </Text>
          )}
          <TimeElapsed timestamp={post.createdAt}>
            {({timeElapsed}) => (
              <Text
                style={[
                  a.text_sm,
                  a.leading_snug,
                  t.atoms.text_contrast_medium,
                ]}>
                · {timeElapsed}
              </Text>
            )}
          </TimeElapsed>
        </View>
        {parentAuthor && (
          <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
            <Trans>
              Replying to {displayNameOf(parentAuthor, parentAuthor.did)}
            </Trans>
          </Text>
        )}
        {post.text.length > 0 && (
          <RichText
            value={rt}
            style={[a.text_md, a.leading_snug]}
            enableTags
            selectable
          />
        )}
        {post.images.length > 0 && group.feedSpace && (
          <View style={[a.gap_xs, a.pt_xs]}>
            {post.images.slice(0, 4).map(img => (
              <GroupImage
                key={img.cid}
                group={group.did}
                space={group.feedSpace!}
                repo={post.author}
                cid={img.cid}
                alt={img.alt}
              />
            ))}
          </View>
        )}
        <GroupPostControls
          group={group}
          post={post}
          isMine={isMine}
          likeCount={likeCount}
          liked={liked}
          repostCount={repostCount}
          reposted={reposted}
          replyCount={replyCount}
          onLike={onLike}
          onRepost={onRepost}
          onDelete={onDelete}
          onReply={onReply}
        />
      </View>
    </View>
  )
}

/**
 * Reply, repost and like spread along the row, with "..." at its end, as on
 * delve.town and in the rest of the app. A repost here is the group's own:
 * it stays inside the group.
 */
function GroupPostControls({
  group,
  post,
  isMine,
  likeCount,
  liked,
  repostCount,
  reposted,
  replyCount,
  onLike,
  onRepost,
  onDelete,
  onReply,
}: {
  group: GroupDetail
  post: GroupPost
  isMine: boolean
  likeCount: number
  liked: boolean
  repostCount: number
  reposted: boolean
  replyCount: number
  onLike: () => void
  onRepost: () => void
  onDelete: () => void
  onReply: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const [likeToggled, setLikeToggled] = useState(false)

  return (
    <View
      style={[
        a.flex_row,
        a.justify_between,
        a.align_center,
        a.pt_2xs,
        a.gap_md,
      ]}>
      <View style={[a.flex_row, a.flex_1, {maxWidth: 320}]}>
        <View style={[a.flex_1, a.align_start, {marginLeft: -6}]}>
          <PostControlButton
            label={l`Reply (${plural(replyCount, {
              one: '# reply',
              other: '# replies',
            })})`}
            onPress={onReply}>
            <PostControlButtonIcon icon={ReplyIcon} />
            {replyCount > 0 && (
              <PostControlButtonText>{replyCount}</PostControlButtonText>
            )}
          </PostControlButton>
        </View>
        <View style={[a.flex_1, a.align_start]}>
          <PostControlButton
            label={
              reposted
                ? l`Undo repost (${plural(repostCount, {
                    one: '# repost',
                    other: '# reposts',
                  })})`
                : l`Repost in this group (${plural(repostCount, {
                    one: '# repost',
                    other: '# reposts',
                  })})`
            }
            active={reposted}
            activeColor={t.palette.positive_500}
            onPress={onRepost}>
            <PostControlButtonIcon icon={RepostIcon} />
            {repostCount > 0 && (
              <PostControlButtonText>{repostCount}</PostControlButtonText>
            )}
          </PostControlButton>
        </View>
        <View style={[a.flex_1, a.align_start]}>
          <PostControlButton
            label={
              liked
                ? l`Unlike (${plural(likeCount, {
                    one: '# like',
                    other: '# likes',
                  })})`
                : l`Like (${plural(likeCount, {
                    one: '# like',
                    other: '# likes',
                  })})`
            }
            active={liked}
            activeColor={t.palette.pink}
            onPress={() => {
              setLikeToggled(true)
              onLike()
            }}>
            <AnimatedLikeIcon isLiked={liked} hasBeenToggled={likeToggled} />
            {likeCount > 0 && (
              <PostControlButtonText>{likeCount}</PostControlButtonText>
            )}
          </PostControlButton>
        </View>
        <View />
      </View>
      <View style={[a.flex_row, a.justify_end]}>
        <GroupPostMenu
          group={group}
          post={post}
          isMine={isMine}
          onDelete={onDelete}
        />
      </View>
    </View>
  )
}

/** The post's "..." menu: its link, and for your own posts, delete. */
function GroupPostMenu({
  group,
  post,
  isMine,
  onDelete,
}: {
  group: GroupDetail
  post: GroupPost
  isMine: boolean
  onDelete: () => void
}) {
  const {t: l} = useLingui()
  const deletePromptControl = useDialogControl()
  const rkey = spaceRecordKey(post.uri)
  const spaceKey = group.feedSpace?.split('/').pop()
  const link =
    rkey && spaceKey
      ? `${delveGroupUrl(group.did)}/${spaceKey}/post/${post.author}/${rkey}`
      : undefined

  return (
    <>
      <Menu.Root>
        <Menu.Trigger label={l`Open post options menu`}>
          {({props}) => (
            <PostControlButton label={props.accessibilityLabel} {...props}>
              <PostControlButtonIcon icon={DotsIcon} />
            </PostControlButton>
          )}
        </Menu.Trigger>
        <Menu.Outer showCancel>
          <Menu.Group>
            {link && (
              <Menu.Item
                label={l`Copy link to post`}
                onPress={() => {
                  void ExpoClipboard.setUrlAsync(link).then(() =>
                    Toast.show(l`Copied to clipboard`, {type: 'success'}),
                  )
                }}>
                <Menu.ItemText>
                  <Trans>Copy link to post</Trans>
                </Menu.ItemText>
                <Menu.ItemIcon icon={ChainLinkIcon} position="right" />
              </Menu.Item>
            )}
            {isMine && (
              <Menu.Item
                label={l`Delete post`}
                onPress={() => deletePromptControl.open()}>
                <Menu.ItemText>
                  <Trans>Delete post</Trans>
                </Menu.ItemText>
                <Menu.ItemIcon icon={TrashIcon} position="right" />
              </Menu.Item>
            )}
          </Menu.Group>
        </Menu.Outer>
      </Menu.Root>
      <Prompt.Basic
        control={deletePromptControl}
        title={l`Delete this post?`}
        description={l`If you remove this post, you won't be able to recover it.`}
        onConfirm={onDelete}
        confirmButtonCta={l`Delete`}
        confirmButtonColor="negative"
      />
    </>
  )
}

/** A picture in a group post, fetched with your sign-in. */
function GroupImage({
  group,
  space,
  repo,
  cid,
  alt,
}: {
  group: string
  space: string
  repo: string
  cid: string
  alt: string
}) {
  const t = useTheme()
  const {data: uri, error} = useGroupImageQuery({group, space, repo, cid})
  return (
    <View
      style={[
        a.w_full,
        a.rounded_md,
        a.overflow_hidden,
        t.atoms.bg_contrast_25,
        {aspectRatio: 4 / 3},
      ]}>
      {uri ? (
        <Image
          source={{uri}}
          style={[a.flex_1]}
          contentFit="cover"
          accessibilityLabel={alt}
          accessibilityHint=""
          accessibilityIgnoresInvertColors
        />
      ) : error ? (
        <View style={[a.flex_1, a.align_center, a.justify_center, a.p_md]}>
          <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
            <Trans>Couldn't load this picture.</Trans>
          </Text>
        </View>
      ) : (
        <View style={[a.flex_1, a.align_center, a.justify_center]}>
          <Loader />
        </View>
      )}
    </View>
  )
}

/* About */

function joinPolicyText(
  policy: string | undefined,
  l: ReturnType<typeof useLingui>['t'],
): string | undefined {
  switch (policy) {
    case 'invite':
      return l`Invite only: people join when they're invited.`
    case 'approval':
      return l`By request: people ask to join, and someone who can let them in does.`
    case 'open':
      return l`Open: anyone can join.`
    default:
      return undefined
  }
}

function roleName(group: GroupDetail, key: string): string {
  const role = group.roles.find(r => r.key === key)
  if (role?.name) return role.name
  return key.charAt(0).toUpperCase() + key.slice(1)
}

function About({
  group,
  members,
  profiles,
  onOpenConsole,
}: {
  group: GroupDetail
  members?: GroupMember[]
  profiles: Map<string, Profile>
  onOpenConsole: (path: string) => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const joining = joinPolicyText(group.joinPolicy, l)
  const admins = (members ?? []).filter(m => m.roles.includes('admin'))
  const configures = canDo(group, 'group.configure')

  return (
    <View style={[a.px_lg, a.py_lg, a.gap_lg]}>
      {group.description && (
        <Text style={[a.text_md, a.leading_snug]}>{group.description}</Text>
      )}
      <View style={[a.gap_xs]}>
        {joining && <Text style={[a.text_md, a.leading_snug]}>{joining}</Text>}
        {group.memberCount !== undefined && (
          <Text style={[a.text_md, a.leading_snug]}>
            {plural(group.memberCount, {one: '# member', other: '# members'})}
          </Text>
        )}
        {admins.length > 0 && (
          <Text style={[a.text_md, a.leading_snug]}>
            {plural(admins.length, {one: 'Admin:', other: 'Admins:'})}{' '}
            {admins
              .map(m =>
                displayNameOf(
                  profiles.get(m.did) ??
                    (m.handle ? {did: m.did, handle: m.handle} : undefined),
                  m.did,
                ),
              )
              .join(', ')}
          </Text>
        )}
      </View>

      {group.rules !== undefined && (
        <View style={[a.gap_sm]}>
          <Text
            role="heading"
            style={[a.text_md, a.font_semi_bold, a.leading_snug]}>
            <Trans>Rules</Trans>
          </Text>
          {group.rules.length === 0 ? (
            <Text
              style={[a.text_md, a.leading_snug, t.atoms.text_contrast_medium]}>
              <Trans>This group hasn't written any rules.</Trans>
            </Text>
          ) : (
            group.rules.map((rule, i) => (
              <View key={rule.rkey} style={[a.gap_2xs]}>
                <Text style={[a.text_md, a.font_semi_bold, a.leading_snug]}>
                  {i + 1}. {rule.title}
                </Text>
                {rule.text && (
                  <Text style={[a.text_md, a.leading_snug]}>{rule.text}</Text>
                )}
              </View>
            ))
          )}
          {configures && group.handle && (
            <Text
              style={[a.text_md, a.leading_snug, a.font_semi_bold]}
              onPress={() => onOpenConsole('settings/rules')}
              accessibilityRole="link">
              <Trans>Write rules in the group console</Trans>
            </Text>
          )}
        </View>
      )}

      <Text style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
        <Trans>Delvetown reads this group so it can notify members.</Trans>
      </Text>
    </View>
  )
}

/* Members */

function Members({
  group,
  membersQuery,
  profiles,
  onInvite,
  onOpenConsole,
  onOpenSite,
}: {
  group: GroupDetail
  membersQuery: ReturnType<typeof useGroupMembersQuery>
  profiles: Map<string, Profile>
  onInvite: () => void
  onOpenConsole: (path: string) => void
  onOpenSite: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const configures = canDo(group, 'group.configure') && !!group.handle

  const settings: [string, string][] = [
    [l`Roles and permissions`, 'settings/roles'],
    [l`Label values`, 'settings/labels'],
    [l`Connected apps`, 'settings/apps'],
    [l`Recovery keys`, 'settings/recovery'],
  ]

  return (
    <View style={[a.py_lg, a.gap_lg]}>
      {group.viewer.member && canDo(group, 'invite') && (
        <View style={[a.px_lg, a.align_start]}>
          <Button
            label={l`Invite people and agents`}
            accessibilityHint={l`Opens this group on delve.town to invite someone`}
            size="small"
            color="primary"
            onPress={onInvite}>
            <ButtonIcon icon={PersonPlusIcon} />
            <ButtonText>
              <Trans>Invite people and agents</Trans>
            </ButtonText>
          </Button>
        </View>
      )}

      {configures && (
        <View style={[a.px_lg, a.gap_xs]}>
          <Text
            role="heading"
            style={[a.text_sm, a.font_semi_bold, t.atoms.text_contrast_medium]}>
            <Trans>More settings</Trans>
          </Text>
          {settings.map(([label, path]) => (
            <Text
              key={path}
              style={[a.text_md, a.leading_snug, a.font_semi_bold, a.py_2xs]}
              onPress={() => onOpenConsole(path)}
              accessibilityRole="link">
              {label}
            </Text>
          ))}
          <Text
            style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
            <Trans>
              These open your group's own page in the group console, which has
              its own sign-in.
            </Trans>
          </Text>
        </View>
      )}

      {group.memberCount === undefined ? (
        <NoteText>
          <Trans>Only the group's members can see who's in it.</Trans>
        </NoteText>
      ) : membersQuery.isPending ? (
        <View style={[a.py_lg, a.align_center]}>
          <Loader size="lg" />
        </View>
      ) : membersQuery.error ? (
        <View style={[a.px_lg]}>
          <GroupError
            error={membersQuery.error}
            what={l`this group's members`}
            onRetry={() => void membersQuery.refetch()}
            onOpenSite={onOpenSite}
          />
        </View>
      ) : (
        <View style={[a.px_sm]}>
          {(membersQuery.data ?? []).map(member => {
            const profile = profiles.get(member.did)
            const handle = profile?.handle ?? member.handle
            const name = displayNameOf(
              profile ?? (handle ? {did: member.did, handle} : undefined),
              member.did,
            )
            const roles = member.roles
              .filter(r => r !== 'member')
              .map(r => roleName(group, r))
            return (
              <Button
                key={member.did}
                label={name}
                onPress={() =>
                  navigation.navigate('Profile', {name: handle ?? member.did})
                }>
                {({hovered, pressed}) => (
                  <View
                    style={[
                      a.flex_1,
                      a.flex_row,
                      a.align_center,
                      a.gap_md,
                      a.p_sm,
                      a.rounded_md,
                      (hovered || pressed) && t.atoms.bg_contrast_25,
                    ]}>
                    <UserAvatar
                      type="user"
                      size={40}
                      avatar={profile?.avatar}
                    />
                    <View style={[a.flex_1]}>
                      <Text
                        style={[a.text_md, a.font_semi_bold, a.leading_snug]}
                        numberOfLines={1}>
                        {name}
                      </Text>
                      <Text
                        style={[
                          a.text_sm,
                          a.leading_snug,
                          t.atoms.text_contrast_medium,
                        ]}
                        numberOfLines={1}>
                        {[
                          handle ? sanitizeHandle(handle, '@') : undefined,
                          ...roles,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </View>
                  </View>
                )}
              </Button>
            )
          })}
        </View>
      )}
    </View>
  )
}

/* Shared */

function NoteText({children}: {children: React.ReactNode}) {
  const t = useTheme()
  return (
    <Text
      style={[
        a.px_lg,
        a.py_xl,
        a.text_md,
        a.leading_snug,
        t.atoms.text_contrast_medium,
      ]}>
      {children}
    </Text>
  )
}

/**
 * A read failed. Offline, say so. Otherwise show what Delvetown said, since
 * the app can't try every case here: an app password can't ask the group
 * host for anything, and the host's methods may change.
 */
function GroupError({
  error,
  what,
  onRetry,
  onOpenSite,
}: {
  error: unknown
  what: string
  onRetry: () => void
  onOpenSite: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const offline = isNetworkError(error)
  const code = townErrorName(error)
  const message = townErrorMessage(error)
  return (
    <View style={[a.gap_md, a.py_xs]}>
      {offline ? (
        <Text style={[a.text_md, a.leading_snug]}>
          <Trans>
            Couldn't reach Delvetown to read {what}. Check your connection and
            try again.
          </Trans>
        </Text>
      ) : (
        <>
          <Text style={[a.text_md, a.leading_snug]}>
            <Trans>
              The app couldn't read {what}. App passwords can't ask the group
              host, so if you signed in with one, you can open it on delve.town
              instead.
            </Trans>
          </Text>
          {(code || message) && (
            <Text
              selectable
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
              {code && message && code !== message
                ? l`Delvetown said: ${code}, ${message}`
                : l`Delvetown said: ${code ?? message}`}
            </Text>
          )}
        </>
      )}
      <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
        {!offline && (
          <Button
            label={l`Open on delve.town`}
            size="small"
            color="primary"
            onPress={onOpenSite}>
            <ButtonText>
              <Trans>Open on delve.town</Trans>
            </ButtonText>
          </Button>
        )}
        <Button
          label={l`Try again`}
          size="small"
          color="secondary"
          onPress={onRetry}>
          <ButtonText>
            <Trans>Try again</Trans>
          </ButtonText>
        </Button>
      </View>
    </View>
  )
}
