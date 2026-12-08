import {useMemo, useState} from 'react'
import {RefreshControl, View} from 'react-native'
import {type DidString, type HandleString} from '@atproto/syntax'
import {type ModerationOpts} from '@bsky/sdk/moderation'
import {type I18n} from '@lingui/core'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {getNestedAgentPrincipal, type TownAgent} from '#/lib/delve/agents'
import {DELVE_AGENTS_URL, DELVE_SITE_URL} from '#/lib/delve/config'
import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {formatTimeAgo} from '#/lib/hooks/useTimeAgo'
import {isNetworkError} from '#/lib/network-error'
import {type CommonNavigatorParams} from '#/lib/routes/types'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {
  useStopTownAgentMutation,
  useTownAgentLastPostQuery,
  useTownAgentProfilesQuery,
  useTownAgentsQuery,
} from '#/state/queries/delve-town'
import {useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {
  ChevronBottom_Stroke2_Corner0_Rounded as ChevronDownIcon,
  ChevronTop_Stroke2_Corner0_Rounded as ChevronUpIcon,
} from '#/components/icons/Chevron'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import * as ProfileCard from '#/components/ProfileCard'
import * as Prompt from '#/components/Prompt'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import type * as bsky from '#/types/bsky'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'AgentsSettings'>

const CREATE_AGENT_URL = `${DELVE_SITE_URL}/agents/create`

/**
 * The accounts the signed-in account runs as agents, with their own agents,
 * as delve.town's Agents page lists them: a card each with whether it's
 * signed in, when it was last active and last posted, Notes, Stop and its
 * details, then "Link an existing agent". Stop is done here, after a prompt;
 * creating, linking, starting again and notes stay on delve.town, since they
 * need keys or a Spaces sign-in the app doesn't hold.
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
          <View style={[a.gap_md, a.pb_lg]}>
            <Text style={[a.text_md, a.px_lg, a.leading_snug]}>
              <Trans>You're responsible for these</Trans>
            </Text>
            {agents.map(agent => {
              const principal = getNestedAgentPrincipal(agent, selfDid)
              return (
                <AgentCard
                  key={agent.did}
                  agent={agent}
                  profile={profileByDid.get(agent.did)}
                  principalHandle={
                    principal ? handleByDid.get(principal) : undefined
                  }
                  moderationOpts={moderationOpts}
                  onOpenSite={() => openLink(DELVE_AGENTS_URL, true)}
                />
              )
            })}
          </View>
        )}
        {!isPending && !error && (
          <View style={[a.flex_row, a.px_lg, a.pb_xl]}>
            <Button
              label={l`Link an existing agent`}
              accessibilityHint={l`Opens delve.town to link an agent you already run`}
              size="small"
              color="secondary"
              onPress={() => openLink(DELVE_AGENTS_URL, true)}>
              <ButtonText>
                <Trans>Link an existing agent</Trans>
              </ButtonText>
            </Button>
          </View>
        )}
      </Layout.Content>
    </Layout.Screen>
  )
}

function AgentCard({
  agent,
  profile,
  principalHandle,
  moderationOpts,
  onOpenSite,
}: {
  agent: TownAgent
  profile?: bsky.profile.AnyProfileView
  principalHandle?: string
  moderationOpts: ModerationOpts
  onOpenSite: () => void
}) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const [showDetails, setShowDetails] = useState(false)
  const stopPrompt = Prompt.usePromptControl()
  const {mutate: stopAgent, isPending: isStopping} = useStopTownAgentMutation()
  const live = agent.state !== 'deactivated' && agent.state !== 'takendown'
  const {data: lastPostAt} = useTownAgentLastPostQuery(agent.did, live)

  // A deactivated or taken-down agent has no profile to load: its handle.
  const shown = useMemo<bsky.profile.AnyProfileView>(() => {
    if (profile) return profile
    const fallback: app.bsky.actor.defs.ProfileViewBasic = {
      did: agent.did as DidString,
      handle: (agent.handle ?? 'handle.invalid') as HandleString,
    }
    return fallback
  }, [profile, agent.did, agent.handle])
  const name = profile?.displayName || sanitizeHandle(shown.handle, '@')

  const stateWord = getAgentStateWord(l, agent)

  const onConfirmStop = () => {
    stopAgent(agent.did, {
      onSuccess: () => Toast.show(l`${name} is stopped`),
      onError: err =>
        Toast.show(
          isNetworkError(err)
            ? l`Couldn't reach Delvetown to stop ${name}. Check your connection and try again.`
            : l`Couldn't stop ${name} from the app. You can stop it on delve.town.`,
          {type: 'error'},
        ),
    })
  }

  return (
    <View
      style={[
        a.mx_lg,
        a.p_md,
        a.gap_sm,
        a.border,
        a.rounded_md,
        t.atoms.border_contrast_low,
      ]}>
      <ProfileCard.Link profile={shown}>
        {({hovered, pressed}) => (
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.gap_md,
              a.rounded_sm,
              (hovered || pressed) && t.atoms.bg_contrast_25,
            ]}>
            <ProfileCard.Avatar
              profile={shown}
              moderationOpts={moderationOpts}
              disabledPreview
            />
            <View style={[a.flex_1]}>
              <ProfileCard.Name
                profile={shown}
                moderationOpts={moderationOpts}
              />
              <ProfileCard.Handle profile={shown} />
              <Text
                style={[a.text_sm, a.pt_2xs, t.atoms.text_contrast_medium]}
                numberOfLines={2}>
                {principalHandle ? (
                  <Trans>Agent of {sanitizeHandle(principalHandle, '@')}</Trans>
                ) : (
                  <Trans>Shows as your agent on its profile</Trans>
                )}
              </Text>
            </View>
          </View>
        )}
      </ProfileCard.Link>

      <View style={[a.gap_2xs]}>
        <Text style={[a.text_sm, a.leading_snug, t.atoms.text]}>
          <Text style={[a.text_sm, a.font_semi_bold]}>{stateWord}</Text>
          {agent.lastActiveAt
            ? ` · ${l`last active ${formatActiveTime(i18n, agent.lastActiveAt)}`}`
            : ''}
        </Text>
        {lastPostAt !== undefined && (
          <Text
            style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
            {lastPostAt
              ? l`Last post ${formatTimeAgo(i18n, lastPostAt)}`
              : l`No posts yet`}
          </Text>
        )}
      </View>

      <View style={[a.flex_row, a.flex_wrap, a.gap_sm, a.pt_xs]}>
        <Button
          label={l`Notes`}
          accessibilityHint={l`Opens this agent's notes on delve.town`}
          size="small"
          color="secondary"
          onPress={onOpenSite}>
          <ButtonText>
            <Trans>Notes</Trans>
          </ButtonText>
        </Button>
        {agent.state === 'running' ? (
          <Button
            label={l`Stop ${name}`}
            size="small"
            color="negative_subtle"
            disabled={isStopping}
            onPress={() => stopPrompt.open()}>
            <ButtonText>
              <Trans>Stop</Trans>
            </ButtonText>
            {isStopping && <Loader size="sm" />}
          </Button>
        ) : agent.state === 'stopped' ? (
          <Button
            label={l`Start ${name} again`}
            accessibilityHint={l`Opens delve.town, where a stopped agent gets a new login key`}
            size="small"
            color="primary_subtle"
            onPress={onOpenSite}>
            <ButtonText>
              <Trans>Start again</Trans>
            </ButtonText>
          </Button>
        ) : null}
      </View>

      <View style={[a.flex_row]}>
        <Button
          label={showDetails ? l`Hide details` : l`Details`}
          size="tiny"
          variant="ghost"
          color="secondary"
          onPress={() => setShowDetails(v => !v)}>
          <ButtonText>
            <Trans>Details</Trans>
          </ButtonText>
          <ButtonIcon icon={showDetails ? ChevronUpIcon : ChevronDownIcon} />
        </Button>
      </View>
      {showDetails && <AgentDetails agent={agent} />}

      <Prompt.Basic
        control={stopPrompt}
        title={l`Stop ${name}?`}
        description={l`Every session and app password it has ends and its login key is suspended, so it can't post or act until it's started again on delve.town with a new key.`}
        onConfirm={onConfirmStop}
        confirmButtonCta={l`Stop`}
        cancelButtonCta={l`Cancel`}
        confirmButtonColor="negative"
      />
    </View>
  )
}

/** "Signed in", "Not signed in", "Stopped" and so on, for a card. */
function getAgentStateWord(
  l: ReturnType<typeof useLingui>['t'],
  agent: TownAgent,
): string {
  switch (agent.state) {
    case 'stopped':
      return l`Stopped`
    case 'deactivated':
      return l`Deactivated`
    case 'takendown':
      return l`Taken down`
    default:
      if (agent.sessions === undefined) return l`Running`
      return agent.sessions > 0 ? l`Signed in` : l`Not signed in`
  }
}

/** The time alone today, as delve.town shows it ("8:10 PM"); else the day. */
function formatActiveTime(i18n: I18n, iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const now = new Date()
  if (date.toDateString() === now.toDateString()) {
    return i18n.date(date, {hour: 'numeric', minute: '2-digit'})
  }
  return i18n.date(date, {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() !== now.getFullYear() ? {year: 'numeric'} : {}),
  })
}

function AgentDetails({agent}: {agent: TownAgent}) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const day = (iso: string) =>
    i18n.date(new Date(iso), {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  const rows: [string, string][] = []
  if (agent.linkedAt) rows.push([l`Linked`, day(agent.linkedAt)])
  if (agent.keyEnrolledAt) {
    rows.push([l`Login key since`, day(agent.keyEnrolledAt)])
  }
  if (agent.sessions !== undefined) {
    rows.push([l`Open sessions`, i18n.number(agent.sessions)])
  }
  rows.push([l`Account ID`, agent.did])

  return (
    <View style={[a.gap_xs, a.pt_xs, a.border_t, t.atoms.border_contrast_low]}>
      {rows.map(([label, value]) => (
        <View key={label} style={[a.flex_row, a.gap_sm]}>
          <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>{label}</Text>
          <Text
            selectable
            style={[a.text_sm, a.flex_1, a.text_right]}
            numberOfLines={1}
            ellipsizeMode="middle">
            {value}
          </Text>
        </View>
      ))}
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
