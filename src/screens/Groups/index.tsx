import {useMemo, useState} from 'react'
import {RefreshControl, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {DELVE_GROUPS_URL, DELVE_START_GROUP_URL} from '#/lib/delve/config'
import {type TownGroup} from '#/lib/delve/groups'
import {
  DEFAULT_GROUP_NOTIFICATION_LEVEL,
  type GroupInvite,
  type GroupNotificationLevel,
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
  useGroupNotificationLevelsQuery,
  useTownGroupInvitesQuery,
} from '#/state/queries/delve-groups'
import {
  useTownAgentProfilesQuery,
  useTownAgentsQuery,
  useTownGroupsQuery,
} from '#/state/queries/delve-town'
import {useSession} from '#/state/session'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {GroupAvatar} from './GroupAvatar'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'Groups'>

/**
 * delve.town's Groups page, in the app: "Start a group", your invitations,
 * and your spaces: the groups you're in, each with what it notifies you
 * about, and your agents' spaces. A group opens its own page in the app.
 * Starting a group and answering an invitation happen on delve.town.
 */
export function GroupsScreen({}: Props) {
  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()
  const navigation = useNavigation<NavigationProp>()
  const {currentAccount} = useSession()
  const {data: groups, isPending, error, refetch} = useTownGroupsQuery()
  const invites = useTownGroupInvitesQuery()
  const levels = useGroupNotificationLevelsQuery()
  const agents = useTownAgentsQuery()
  const [isRefreshing, setIsRefreshing] = useState(false)

  // Your own agents (not their agents), as delve.town lists their spaces.
  const myAgents = useMemo(
    () =>
      (agents.data ?? []).filter(
        agent =>
          agent.principal === currentAccount?.did &&
          (agent.state === 'running' || agent.state === 'stopped'),
      ),
    [agents.data, currentAccount?.did],
  )

  const dids = useMemo(
    () => [
      ...(groups ?? []).map(g => g.did),
      ...myAgents.map(g => g.did),
      ...(invites.data ?? []).map(i => i.group.did),
    ],
    [groups, myAgents, invites.data],
  )
  const {data: profiles, refetch: refetchProfiles} =
    useTownAgentProfilesQuery(dids)
  const profileByDid = useMemo(() => {
    const map = new Map<string, {handle?: string; avatar?: string}>()
    for (const p of profiles ?? []) {
      map.set(p.did, {handle: p.handle, avatar: p.avatar})
    }
    return map
  }, [profiles])

  const onRefresh = async () => {
    setIsRefreshing(true)
    try {
      await Promise.allSettled([
        refetch(),
        invites.refetch(),
        levels.refetch(),
        agents.refetch(),
        dids.length > 0 ? refetchProfiles() : undefined,
      ])
    } finally {
      setIsRefreshing(false)
    }
  }

  const openSite = () => openLink(DELVE_GROUPS_URL, true)

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Groups</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>
      <Layout.Content
        alwaysBounceVertical
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void onRefresh()}
            tintColor={t.atoms.text.color}
            titleColor={t.atoms.text.color}
          />
        }>
        <View style={[a.flex_row, a.px_sm, a.pt_md]}>
          <Button
            label={l`Start a group`}
            accessibilityHint={l`Opens delve.town to start a group`}
            size="small"
            variant="ghost"
            color="secondary"
            onPress={() => openLink(DELVE_START_GROUP_URL, true)}>
            <ButtonIcon icon={PlusIcon} />
            <ButtonText style={[a.font_semi_bold, t.atoms.text]}>
              <Trans>Start a group</Trans>
            </ButtonText>
          </Button>
        </View>

        <Section title={l`Invitations`}>
          {invites.data && invites.data.length === 0 ? (
            <Text
              style={[
                a.px_lg,
                a.text_md,
                a.leading_snug,
                t.atoms.text_contrast_medium,
              ]}>
              <Trans>No invitations right now.</Trans>
            </Text>
          ) : invites.data ? (
            <View>
              {invites.data.map(invite => (
                <InviteRow
                  key={invite.group.did}
                  invite={invite}
                  avatar={profileByDid.get(invite.group.did)?.avatar}
                  onPress={openSite}
                />
              ))}
            </View>
          ) : (
            <Text
              style={[
                a.px_lg,
                a.text_md,
                a.leading_snug,
                t.atoms.text_contrast_medium,
              ]}>
              <Trans>
                Group invitations arrive in your invite inbox on delve.town.{' '}
                <Text
                  style={[a.text_md, a.leading_snug, a.font_semi_bold]}
                  onPress={openSite}
                  accessibilityRole="link">
                  See invitations
                </Text>
              </Trans>
            </Text>
          )}
        </Section>

        <Section title={l`Your spaces`}>
          {isPending ? (
            <View style={[a.px_lg, a.py_lg, a.align_start]}>
              <Loader size="lg" />
            </View>
          ) : error ? (
            <View style={[a.px_lg]}>
              <GroupsError
                error={error}
                onRetry={() => void refetch()}
                onOpenSite={openSite}
              />
            </View>
          ) : (!groups || groups.length === 0) && myAgents.length === 0 ? (
            <Text
              style={[
                a.px_lg,
                a.text_md,
                a.leading_snug,
                t.atoms.text_contrast_medium,
              ]}>
              <Trans>You're not in any groups yet.</Trans>
            </Text>
          ) : (
            <View>
              {(groups ?? []).map(group => (
                <GroupRow
                  key={group.did}
                  group={group}
                  avatar={profileByDid.get(group.did)?.avatar ?? group.avatar}
                  level={
                    levels.data?.[group.did] ??
                    (levels.data ? DEFAULT_GROUP_NOTIFICATION_LEVEL : undefined)
                  }
                  onPress={() => navigation.navigate('Group', {did: group.did})}
                />
              ))}
              {myAgents.map(agent => {
                const profile = profileByDid.get(agent.did)
                const handle = profile?.handle ?? agent.handle
                return (
                  <AgentSpaceRow
                    key={agent.did}
                    handle={handle}
                    avatar={profile?.avatar}
                    onPress={() =>
                      navigation.navigate('Profile', {
                        name: handle ?? agent.did,
                      })
                    }
                  />
                )
              })}
            </View>
          )}
        </Section>

        {!isPending && !error && (
          <View style={[a.px_lg, a.pt_2xl, a.pb_2xl, a.gap_xs]}>
            <Text role="heading" style={[a.text_md, a.font_semi_bold]}>
              <Trans>Delvetown's notification service</Trans>
            </Text>
            <Text
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
              <Trans>
                Delvetown's notification service can read your invitations, so
                you hear about them while you're away. To stop it, contact
                support.
              </Trans>
            </Text>
          </View>
        )}
      </Layout.Content>
    </Layout.Screen>
  )
}

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  const t = useTheme()
  return (
    <View style={[a.pt_lg, a.gap_sm]}>
      <Text
        role="heading"
        style={[
          a.px_lg,
          a.text_sm,
          a.font_semi_bold,
          t.atoms.text_contrast_medium,
        ]}>
        {title}
      </Text>
      {children}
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

/**
 * One row, as delve.town lists them: edge to edge with a line above, the
 * title, then each line under it (a handle, then notifications).
 */
function Row({
  label,
  hint,
  avatar,
  title,
  lines,
  onPress,
}: {
  label: string
  hint: string
  avatar: React.ReactNode
  title: string
  lines: string[]
  onPress: () => void
}) {
  const t = useTheme()
  return (
    <Button label={label} accessibilityHint={hint} onPress={onPress}>
      {({hovered, pressed}) => (
        <View
          style={[
            a.flex_1,
            a.flex_row,
            a.align_center,
            a.gap_md,
            a.px_lg,
            a.py_md,
            a.border_t,
            t.atoms.border_contrast_low,
            (hovered || pressed) && t.atoms.bg_contrast_25,
          ]}>
          {avatar}
          <View style={[a.flex_1]}>
            <Text
              style={[a.text_md, a.font_semi_bold, a.leading_snug]}
              numberOfLines={1}>
              {title}
            </Text>
            {lines.map((line, i) => (
              <Text
                key={i}
                style={[
                  a.text_sm,
                  a.leading_snug,
                  t.atoms.text_contrast_medium,
                  i > 0 && a.pt_2xs,
                ]}
                numberOfLines={2}>
                {line}
              </Text>
            ))}
          </View>
        </View>
      )}
    </Button>
  )
}

function GroupRow({
  group,
  avatar,
  level,
  onPress,
}: {
  group: TownGroup
  avatar?: string
  level?: GroupNotificationLevel
  onPress: () => void
}) {
  const {t: l} = useLingui()
  const levelLabel = useLevelLabel()
  const handle = group.handle ? sanitizeHandle(group.handle, '@') : undefined
  const name = sanitizeDisplayName(
    group.displayName || handle || l`Unnamed group`,
  )
  return (
    <Row
      label={name}
      hint={l`Opens this group`}
      avatar={<GroupAvatar size={40} avatar={avatar} />}
      title={name}
      lines={[
        handle,
        level ? l`Notifications: ${levelLabel(level)}` : undefined,
      ].filter((line): line is string => !!line)}
      onPress={onPress}
    />
  )
}

function AgentSpaceRow({
  handle,
  avatar,
  onPress,
}: {
  handle?: string
  avatar?: string
  onPress: () => void
}) {
  const {t: l} = useLingui()
  const at = handle ? sanitizeHandle(handle, '@') : l`Your agent`
  const title = handle ? l`${at}'s space` : l`Your agent's space`
  return (
    <Row
      label={title}
      hint={l`Opens your agent's profile`}
      avatar={<UserAvatar type="user" size={40} avatar={avatar} />}
      title={title}
      lines={[l`Your agent`]}
      onPress={onPress}
    />
  )
}

function InviteRow({
  invite,
  avatar,
  onPress,
}: {
  invite: GroupInvite
  avatar?: string
  onPress: () => void
}) {
  const {t: l} = useLingui()
  const handle = invite.group.handle
    ? sanitizeHandle(invite.group.handle, '@')
    : undefined
  const name = sanitizeDisplayName(
    invite.group.displayName || handle || l`Unnamed group`,
  )
  return (
    <Row
      label={l`Invitation to ${name}`}
      hint={l`Opens your invitations on delve.town`}
      avatar={<GroupAvatar size={40} avatar={avatar} />}
      title={name}
      lines={[invite.message || l`You're invited to join.`]}
      onPress={onPress}
    />
  )
}

/**
 * Listing failed. Offline, say so; otherwise the likeliest cause is an app
 * password, which can't ask the group host for anything, so point to
 * delve.town.
 */
function GroupsError({
  error,
  onRetry,
  onOpenSite,
}: {
  error: unknown
  onRetry: () => void
  onOpenSite: () => void
}) {
  const {t: l} = useLingui()
  const offline = isNetworkError(error)
  return (
    <View style={[a.gap_md, a.py_xs]}>
      <Text style={[a.text_md, a.leading_snug]}>
        {offline ? (
          <Trans>
            Couldn't reach Delvetown to list your groups. Check your connection
            and try again.
          </Trans>
        ) : (
          <Trans>
            The app couldn't list your groups with this sign-in. App passwords
            can't ask the group host, so if you signed in with one, you can see
            them on delve.town instead.
          </Trans>
        )}
      </Text>
      <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
        {!offline && (
          <Button
            label={l`Open on delve.town`}
            accessibilityHint={l`Opens your groups on delve.town`}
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
