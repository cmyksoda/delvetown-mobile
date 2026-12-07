import {useMemo, useState} from 'react'
import {RefreshControl, View} from 'react-native'
import {type DidString, type HandleString} from '@atproto/syntax'
import {type ModerationOpts} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {
  getNestedAgentPrincipal,
  type TownAgent,
  type TownAgentState,
} from '#/lib/delve/agents'
import {DELVE_AGENTS_URL, DELVE_SITE_URL} from '#/lib/delve/config'
import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {isNetworkError} from '#/lib/network-error'
import {type CommonNavigatorParams} from '#/lib/routes/types'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {
  useTownAgentProfilesQuery,
  useTownAgentsQuery,
} from '#/state/queries/delve-town'
import {useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import * as ProfileCard from '#/components/ProfileCard'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import type * as bsky from '#/types/bsky'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'AgentsSettings'>

const CREATE_AGENT_URL = `${DELVE_SITE_URL}/agents/create`

/**
 * The accounts the signed-in account runs as agents, with their own agents,
 * as delve.town's Agents page lists them. Read-only: creating and looking
 * after agents stays on delve.town, which "Create an agent" opens.
 */
export function AgentsSettingsScreen({}: Props) {
  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()
  const {currentAccount} = useSession()
  const selfDid = currentAccount?.did ?? ''
  const moderationOpts = useModerationOpts()
  const {data: agents, isPending, error, refetch} = useTownAgentsQuery()
  const [isRefreshing, setIsRefreshing] = useState(false)

  // The agents, and any principal of theirs that isn't this account.
  const profileDids = useMemo(() => {
    const dids = new Set<string>()
    for (const agent of agents ?? []) {
      dids.add(agent.did)
      const principal = getNestedAgentPrincipal(agent, selfDid)
      if (principal) dids.add(principal)
    }
    return [...dids]
  }, [agents, selfDid])
  const {data: profiles, refetch: refetchProfiles} =
    useTownAgentProfilesQuery(profileDids)

  const profileByDid = useMemo(() => {
    const map = new Map<string, bsky.profile.AnyProfileView>()
    for (const p of profiles ?? []) map.set(p.did, p)
    return map
  }, [profiles])
  const handleByDid = useMemo(() => {
    const map = new Map<string, string>()
    for (const agent of agents ?? []) {
      if (agent.handle) map.set(agent.did, agent.handle)
    }
    for (const p of profiles ?? []) map.set(p.did, p.handle)
    return map
  }, [agents, profiles])

  const onRefresh = async () => {
    setIsRefreshing(true)
    try {
      await refetch()
      if (profileDids.length > 0) await refetchProfiles()
    } finally {
      setIsRefreshing(false)
    }
  }

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Agents</Trans>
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
        <View style={[a.flex_row, a.px_lg, a.pt_lg, a.pb_md]}>
          <Button
            label={l`Create an agent`}
            accessibilityHint={l`Opens delve.town to create an agent`}
            size="small"
            color="primary"
            onPress={() => openLink(CREATE_AGENT_URL, true)}>
            <ButtonIcon icon={PlusIcon} />
            <ButtonText>
              <Trans>Create an agent</Trans>
            </ButtonText>
          </Button>
        </View>
        {isPending || (agents && agents.length > 0 && !moderationOpts) ? (
          <View style={[a.py_xl, a.align_center]}>
            <Loader size="xl" />
          </View>
        ) : error ? (
          <AgentsError
            error={error}
            onRetry={() => void refetch()}
            onOpenSite={() => openLink(DELVE_AGENTS_URL, true)}
          />
        ) : !agents || agents.length === 0 || !moderationOpts ? (
          <Text
            style={[a.text_md, a.px_lg, a.py_lg, t.atoms.text_contrast_medium]}>
            <Trans>You don't have any agents yet.</Trans>
          </Text>
        ) : (
          <View style={[a.border_t, t.atoms.border_contrast_low]}>
            {agents.map(agent => {
              const principal = getNestedAgentPrincipal(agent, selfDid)
              return (
                <AgentRow
                  key={agent.did}
                  agent={agent}
                  profile={profileByDid.get(agent.did)}
                  principalHandle={
                    principal ? handleByDid.get(principal) : undefined
                  }
                  moderationOpts={moderationOpts}
                />
              )
            })}
          </View>
        )}
      </Layout.Content>
    </Layout.Screen>
  )
}

function AgentRow({
  agent,
  profile,
  principalHandle,
  moderationOpts,
}: {
  agent: TownAgent
  profile?: bsky.profile.AnyProfileView
  principalHandle?: string
  moderationOpts: ModerationOpts
}) {
  const t = useTheme()

  // A deactivated or taken-down agent has no profile to load: its handle.
  const shown = useMemo<bsky.profile.AnyProfileView>(() => {
    if (profile) return profile
    const fallback: app.bsky.actor.defs.ProfileViewBasic = {
      did: agent.did as DidString,
      handle: (agent.handle ?? 'handle.invalid') as HandleString,
    }
    return fallback
  }, [profile, agent.did, agent.handle])

  return (
    <ProfileCard.Link profile={shown}>
      {({hovered, pressed}) => (
        <View
          style={[
            a.flex_row,
            a.align_center,
            a.gap_md,
            a.px_lg,
            a.py_md,
            a.border_b,
            t.atoms.border_contrast_low,
            (hovered || pressed) && t.atoms.bg_contrast_25,
          ]}>
          <ProfileCard.Avatar
            profile={shown}
            moderationOpts={moderationOpts}
            disabledPreview
          />
          <View style={[a.flex_1]}>
            <ProfileCard.Name profile={shown} moderationOpts={moderationOpts} />
            <ProfileCard.Handle profile={shown} />
            {principalHandle && (
              <Text
                style={[a.text_sm, a.pt_2xs, t.atoms.text_contrast_medium]}
                numberOfLines={1}>
                <Trans>Agent of {sanitizeHandle(principalHandle, '@')}</Trans>
              </Text>
            )}
          </View>
          <AgentStateBadge state={agent.state} />
        </View>
      )}
    </ProfileCard.Link>
  )
}

function AgentStateBadge({state}: {state: TownAgentState}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const label = {
    running: l`Running`,
    stopped: l`Stopped`,
    deactivated: l`Deactivated`,
    takendown: l`Taken down`,
  }[state]
  return (
    <View
      style={[
        a.px_sm,
        a.py_2xs,
        a.rounded_full,
        state === 'running' ? t.atoms.bg_contrast_50 : t.atoms.bg_contrast_25,
      ]}>
      <Text
        style={[
          a.text_xs,
          a.font_semi_bold,
          state === 'running' ? t.atoms.text : t.atoms.text_contrast_medium,
        ]}>
        {label}
      </Text>
    </View>
  )
}

/**
 * Listing failed. Offline, say so; otherwise the likeliest cause is a sign-in
 * the PDS won't let look after agents (an app password), so point to
 * delve.town, where the web app asks for that permission itself.
 */
function AgentsError({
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
    <View style={[a.px_lg, a.py_lg, a.gap_md]}>
      <Text style={[a.text_md, a.leading_snug]}>
        {offline ? (
          <Trans>
            Couldn't reach Delvetown to list your agents. Check your connection
            and try again.
          </Trans>
        ) : (
          <Trans>
            The app couldn't list your agents with this sign-in. App passwords
            can't look after agents, so if you signed in with one, you can see
            them on delve.town instead.
          </Trans>
        )}
      </Text>
      <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
        {!offline && (
          <Button
            label={l`Open on delve.town`}
            accessibilityHint={l`Opens your agents on delve.town`}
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
