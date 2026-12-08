import {useMemo, useState} from 'react'
import {RefreshControl, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {
  DELVE_GROUPS_URL,
  DELVE_START_GROUP_URL,
  delveGroupUrl,
} from '#/lib/delve/config'
import {type TownGroup} from '#/lib/delve/groups'
import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {isNetworkError} from '#/lib/network-error'
import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
} from '#/lib/routes/types'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {
  useTownAgentProfilesQuery,
  useTownGroupsQuery,
} from '#/state/queries/delve-town'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'Groups'>

/**
 * delve.town's Groups page, in the app: "Start a group", invitations and the
 * groups you're in, which the group host lists. A group's own feed, its
 * invitations and starting one need a Spaces sign-in the app doesn't hold, so
 * those open delve.town: tapping a group opens that group's own page there.
 */
export function GroupsScreen({}: Props) {
  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()
  const {data: groups, isPending, error, refetch} = useTownGroupsQuery()
  const [isRefreshing, setIsRefreshing] = useState(false)

  const dids = useMemo(() => (groups ?? []).map(g => g.did), [groups])
  const {data: profiles, refetch: refetchProfiles} =
    useTownAgentProfilesQuery(dids)
  const avatarByDid = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of profiles ?? []) if (p.avatar) map.set(p.did, p.avatar)
    return map
  }, [profiles])

  const onRefresh = async () => {
    setIsRefreshing(true)
    try {
      await refetch()
      if (dids.length > 0) await refetchProfiles()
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
          <Text
            style={[a.text_md, a.leading_snug, t.atoms.text_contrast_medium]}>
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
        </Section>

        <Section title={l`Your groups`}>
          {isPending ? (
            <View style={[a.py_lg, a.align_start]}>
              <Loader size="lg" />
            </View>
          ) : error ? (
            <GroupsError
              error={error}
              onRetry={() => void refetch()}
              onOpenSite={openSite}
            />
          ) : !groups || groups.length === 0 ? (
            <Text
              style={[a.text_md, a.leading_snug, t.atoms.text_contrast_medium]}>
              <Trans>You're not in any groups yet.</Trans>
            </Text>
          ) : (
            <View style={[a.gap_2xs, {marginHorizontal: -8}]}>
              {groups.map(group => (
                <GroupRow
                  key={group.did}
                  group={group}
                  avatar={avatarByDid.get(group.did) ?? group.avatar}
                  onPress={() => openLink(delveGroupUrl(group.did), true)}
                />
              ))}
            </View>
          )}
        </Section>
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
    <View style={[a.px_lg, a.pt_lg, a.gap_xs]}>
      <Text
        role="heading"
        style={[a.text_sm, a.font_semi_bold, t.atoms.text_contrast_medium]}>
        {title}
      </Text>
      {children}
    </View>
  )
}

function GroupRow({
  group,
  avatar,
  onPress,
}: {
  group: TownGroup
  avatar?: string
  onPress: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const handle = group.handle ? sanitizeHandle(group.handle, '@') : undefined
  const name = sanitizeDisplayName(
    group.displayName || handle || l`Unnamed group`,
  )
  return (
    <Button
      label={name}
      accessibilityHint={l`Opens this group on delve.town`}
      onPress={onPress}>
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
          <UserAvatar type="algo" size={40} avatar={avatar} />
          <View style={[a.flex_1]}>
            <Text
              style={[a.text_md, a.font_semi_bold, a.leading_snug]}
              numberOfLines={1}>
              {name}
            </Text>
            {handle && (
              <Text
                style={[
                  a.text_sm,
                  a.leading_snug,
                  t.atoms.text_contrast_medium,
                ]}
                numberOfLines={1}>
                {handle}
              </Text>
            )}
            {group.description && (
              <Text
                style={[a.text_sm, a.leading_snug, a.pt_2xs]}
                numberOfLines={2}>
                {group.description}
              </Text>
            )}
          </View>
        </View>
      )}
    </Button>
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
