import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {
  type InfiniteData,
  type QueryKey,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {
  createGroupPost,
  deleteGroupRecord,
  getGroupImage,
  getGroupNotificationLevels,
  getTownGroup,
  GROUP_LIKE_COLLECTION,
  type GroupLike,
  type GroupNotificationLevel,
  type GroupPost,
  likeGroupPost,
  listGroupInvites,
  listGroupLikes,
  listGroupMembers,
  listGroupPosts,
  setGroupNotificationLevel,
  type StrongRef,
} from '#/lib/delve/groupSpace'
import {STALE} from '#/state/queries'
import {useAppviewClient, useMaybePdsClient, useSession} from '#/state/session'

/*
 * A group's own page: its details, feed, likes and members from Delvetown's
 * group host, and the member's own posts and likes in it. Everything here
 * needs a full password sign-in (the PDS mints no service auth for an app
 * password), so each query fails for one and the screen says why.
 */

const ROOT = 'delve-group'

export const townGroupQueryKey = (did: string) => [ROOT, 'group', did]
const postsQueryKey = (group: string, space: string) => [
  ROOT,
  'posts',
  group,
  space,
]
const likesQueryKey = (group: string, space: string) => [
  ROOT,
  'likes',
  group,
  space,
]
const membersQueryKey = (group: string) => [ROOT, 'members', group]
const invitesQueryKey = (me: string) => [ROOT, 'invites', me]
const levelsQueryKey = (me: string) => [ROOT, 'notification-levels', me]
const imageQueryKey = (space: string, repo: string, cid: string) => [
  ROOT,
  'image',
  space,
  repo,
  cid,
]

/** A group, as the signed-in member sees it (`getGroup`). */
export function useTownGroupQuery(did: string) {
  const client = useMaybePdsClient()
  const {currentAccount} = useSession()
  return useQuery({
    enabled: !!client && !!currentAccount && !!did,
    staleTime: STALE.SECONDS.THIRTY,
    queryKey: townGroupQueryKey(did),
    queryFn: async () => {
      if (!client) throw new Error('Not signed in')
      return getTownGroup(client, did)
    },
  })
}

type PostsPage = {posts: GroupPost[]; cursor?: string}

/** A group's feed, newest first, a page of 50 at a time. */
export function useGroupPostsQuery(group: string, space: string | undefined) {
  const client = useMaybePdsClient()
  return useInfiniteQuery<
    PostsPage,
    Error,
    InfiniteData<PostsPage>,
    QueryKey,
    string | undefined
  >({
    enabled: !!client && !!group && !!space,
    staleTime: STALE.SECONDS.THIRTY,
    queryKey: postsQueryKey(group, space ?? ''),
    queryFn: async ({pageParam}) => {
      if (!client || !space) throw new Error('Not signed in')
      return listGroupPosts(client, group, space, pageParam)
    },
    initialPageParam: undefined,
    getNextPageParam: last => last.cursor,
  })
}

/** The likes in a group's feed, for the counts and your own. */
export function useGroupLikesQuery(group: string, space: string | undefined) {
  const client = useMaybePdsClient()
  return useQuery({
    enabled: !!client && !!group && !!space,
    staleTime: STALE.SECONDS.THIRTY,
    queryKey: likesQueryKey(group, space ?? ''),
    queryFn: async (): Promise<GroupLike[]> => {
      if (!client || !space) throw new Error('Not signed in')
      return listGroupLikes(client, group, space)
    },
  })
}

/** A group's members and their roles, for whoever may read them. */
export function useGroupMembersQuery(group: string, enabled = true) {
  const client = useMaybePdsClient()
  return useQuery({
    enabled: enabled && !!client && !!group,
    staleTime: STALE.MINUTES.ONE,
    queryKey: membersQueryKey(group),
    queryFn: async () => {
      if (!client) throw new Error('Not signed in')
      return listGroupMembers(client, group)
    },
  })
}

/** The signed-in account's own group invites that still wait. */
export function useTownGroupInvitesQuery() {
  const client = useMaybePdsClient()
  const {currentAccount} = useSession()
  return useQuery({
    enabled: !!client && !!currentAccount,
    staleTime: STALE.SECONDS.THIRTY,
    queryKey: invitesQueryKey(currentAccount?.did ?? ''),
    queryFn: async () => {
      if (!client) throw new Error('Not signed in')
      return listGroupInvites(client)
    },
  })
}

/**
 * What each group notifies you about, by group DID, where you chose; a group
 * missing here is at the default, mentions and replies.
 */
export function useGroupNotificationLevelsQuery() {
  const client = useAppviewClient()
  const {currentAccount} = useSession()
  return useQuery({
    enabled: !!currentAccount,
    staleTime: STALE.MINUTES.ONE,
    queryKey: levelsQueryKey(currentAccount?.did ?? ''),
    queryFn: () => getGroupNotificationLevels(client),
  })
}

/** Sets what one group notifies you about, as the web's bell does. */
export function useSetGroupNotificationLevelMutation() {
  const client = useAppviewClient()
  const {currentAccount} = useSession()
  const queryClient = useQueryClient()
  const key = levelsQueryKey(currentAccount?.did ?? '')
  return useMutation({
    mutationFn: async ({
      group,
      level,
    }: {
      group: string
      level: GroupNotificationLevel
    }) => {
      await setGroupNotificationLevel(client, group, level)
    },
    onSuccess: (_data, {group, level}) => {
      queryClient.setQueryData<Record<string, GroupNotificationLevel>>(
        key,
        old => ({...old, [group]: level}),
      )
    },
    onSettled: () => {
      void queryClient.invalidateQueries({queryKey: key})
    },
  })
}

/**
 * Posts to a group's feed, or answers a post in it. Mentions are resolved
 * the way the app's composer does (`detectFacets`), so a handle that names
 * no account stays plain text.
 */
export function useCreateGroupPostMutation(
  group: string,
  space: string | undefined,
) {
  const client = useMaybePdsClient()
  const appviewClient = useAppviewClient()
  const {currentAccount} = useSession()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      text,
      reply,
    }: {
      text: string
      reply?: {root: StrongRef; parent: StrongRef}
    }) => {
      if (!client || !currentAccount || !space) {
        throw new Error('Not signed in')
      }
      const rt = new RichTextAPI({text: text.trim()})
      await rt.detectFacets(appviewClient)
      return createGroupPost(client, {
        me: currentAccount.did,
        space,
        text: rt.text,
        facets: rt.facets,
        reply,
      })
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: postsQueryKey(group, space ?? ''),
      })
    },
  })
}

/** Likes a post in a group's feed, or takes your like back. */
export function useToggleGroupLikeMutation(
  group: string,
  space: string | undefined,
) {
  const client = useMaybePdsClient()
  const {currentAccount} = useSession()
  const queryClient = useQueryClient()
  const key = likesQueryKey(group, space ?? '')
  return useMutation({
    mutationFn: async ({
      post,
      myLike,
    }: {
      post: StrongRef
      myLike?: GroupLike
    }) => {
      if (!client || !currentAccount || !space) {
        throw new Error('Not signed in')
      }
      if (myLike) {
        await deleteGroupRecord(client, {
          me: currentAccount.did,
          space,
          collection: GROUP_LIKE_COLLECTION,
          uri: myLike.uri,
        })
        return undefined
      }
      return likeGroupPost(client, {
        me: currentAccount.did,
        space,
        subject: post,
      })
    },
    onSuccess: (made, {post, myLike}) => {
      if (!currentAccount) return
      queryClient.setQueryData<GroupLike[]>(key, old => {
        const rest = (old ?? []).filter(l => l.uri !== myLike?.uri)
        return made
          ? [
              {uri: made.uri, author: currentAccount.did, subject: post.uri},
              ...rest,
            ]
          : rest
      })
    },
  })
}

/** A picture in a group's feed, fetched with the member's service auth. */
export function useGroupImageQuery({
  group,
  space,
  repo,
  cid,
}: {
  group: string
  space: string
  repo: string
  cid: string
}) {
  const client = useMaybePdsClient()
  return useQuery({
    enabled: !!client,
    staleTime: STALE.INFINITY,
    gcTime: STALE.MINUTES.THIRTY,
    queryKey: imageQueryKey(space, repo, cid),
    queryFn: async () => {
      if (!client) throw new Error('Not signed in')
      return getGroupImage(client, {group, space, repo, cid})
    },
  })
}
