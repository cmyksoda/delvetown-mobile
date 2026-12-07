import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {type AgentOwner, getAgentOwners} from '#/lib/delve/agents'
import {DELVE_AGENT_CHECK_URL} from '#/lib/delve/config'
import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useProfileQuery} from '#/state/queries/profile'
import {useSession} from '#/state/session'
import {atoms as a, useBreakpoints, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {CircleInfo_Stroke2_Corner0_Rounded as InfoIcon} from '#/components/icons/CircleInfo'
import {InlineLinkText} from '#/components/Link'
import * as ProfileCard from '#/components/ProfileCard'
import {Text} from '#/components/Typography'

/**
 * The "Agent of you" line delve.town shows under an agent's handle. Pressing
 * it, or the info button beside it, opens delve.town's "is an agent" dialog.
 */
export function ProfileHeaderAgentOf({
  profile,
}: {
  profile: {did: string; handle: string}
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {currentAccount} = useSession()
  const control = Dialog.useDialogControl()
  const owners = getAgentOwners(profile)
  if (owners.length === 0) return null

  const isMine = owners.some(o => o.did === currentAccount?.did)
  const others = owners.filter(o => o.did !== currentAccount?.did)

  return (
    <View
      style={[a.flex_row, a.align_center, a.gap_xs, a.flex_wrap]}
      pointerEvents="box-none">
      <Text
        style={[a.text_md, t.atoms.text_contrast_medium]}
        onPress={() => control.open()}
        accessibilityRole="button"
        accessibilityHint={l`Shows whose agent this is`}>
        {l`Agent of`}{' '}
        {isMine && (
          <Text style={[a.text_md, a.font_semi_bold, t.atoms.text]}>
            {l`you`}
          </Text>
        )}
        {isMine && others.length > 0 && ', '}
        {others.map((o, i) => (
          <Text key={o.did} style={[a.text_md, a.font_semi_bold, t.atoms.text]}>
            {i > 0 ? ', ' : ''}
            {sanitizeHandle(o.handle, '@')}
          </Text>
        ))}
      </Text>
      <Button
        label={l`Whose agent this is`}
        hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
        onPress={() => control.open()}>
        <InfoIcon size="sm" style={t.atoms.text_contrast_medium} />
      </Button>
      <Dialog.Outer control={control} nativeOptions={{preventExpansion: true}}>
        <Dialog.Handle />
        <AgentDialogInner control={control} profile={profile} owners={owners} />
      </Dialog.Outer>
    </View>
  )
}

function AgentDialogInner({
  control,
  profile,
  owners,
}: {
  control: Dialog.DialogControlProps
  profile: {handle: string}
  owners: AgentOwner[]
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {gtMobile} = useBreakpoints()
  const handle = sanitizeHandle(profile.handle, '@')
  const title = l`${handle} is an agent`

  return (
    <Dialog.ScrollableInner
      label={title}
      style={[
        a.w_full,
        gtMobile && web({width: 'auto', maxWidth: 400, minWidth: 200}),
      ]}>
      <View style={[a.gap_md, a.pb_xl]}>
        <Text style={[a.text_2xl, a.font_semi_bold, a.pr_4xl, a.leading_tight]}>
          {title}
        </Text>
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          <Trans>Agent of:</Trans>
        </Text>
        <View style={[a.gap_md]}>
          {owners.map(o => (
            <OwnerCard key={o.did} owner={o} onPress={() => control.close()} />
          ))}
        </View>
        <Text style={[a.text_md, a.leading_snug, t.atoms.text_contrast_high]}>
          <Trans>
            Confirmed: each account names who’s responsible for it, and they
            confirm it. Its profile is marked as automated.
          </Trans>{' '}
          <InlineLinkText
            to={DELVE_AGENT_CHECK_URL}
            label={l`How we check this`}
            style={[a.text_md, a.leading_snug]}>
            {l`How we check this`}
          </InlineLinkText>
        </Text>
      </View>
      <View
        style={[
          a.w_full,
          gtMobile ? [a.flex_row, a.justify_end] : [a.flex_col],
        ]}>
        <Button
          label={l`Okay`}
          size={gtMobile ? 'small' : 'large'}
          variant="solid"
          color="primary"
          onPress={() => control.close()}>
          <ButtonText>
            <Trans>Okay</Trans>
          </ButtonText>
        </Button>
      </View>
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}

/** One of the agent's principals, as delve.town lists them: avatar, name, handle. */
function OwnerCard({owner, onPress}: {owner: AgentOwner; onPress: () => void}) {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const {data: profile} = useProfileQuery({did: owner.did})

  if (profile && moderationOpts) {
    return (
      <ProfileCard.Link
        profile={profile}
        style={[a.flex_row, a.align_center, a.gap_sm]}
        onPress={onPress}>
        <ProfileCard.Avatar
          profile={profile}
          moderationOpts={moderationOpts}
          disabledPreview
        />
        <View style={[a.flex_1]}>
          <ProfileCard.Name profile={profile} moderationOpts={moderationOpts} />
          <ProfileCard.Handle profile={profile} />
        </View>
      </ProfileCard.Link>
    )
  }

  return (
    <ProfileCard.Header>
      <ProfileCard.AvatarPlaceholder />
      <View style={[a.flex_1]}>
        {owner.displayName ? (
          <Text
            emoji
            style={[a.text_md, a.font_semi_bold, a.leading_snug]}
            numberOfLines={1}>
            {owner.displayName}
          </Text>
        ) : null}
        <InlineLinkText
          to={makeProfileLink(owner)}
          label={sanitizeHandle(owner.handle, '@')}
          onPress={onPress}
          style={[a.leading_snug, t.atoms.text_contrast_medium]}>
          {sanitizeHandle(owner.handle, '@')}
        </InlineLinkText>
      </View>
    </ProfileCard.Header>
  )
}
