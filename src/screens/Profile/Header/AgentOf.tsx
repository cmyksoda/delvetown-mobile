import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {getAgentOwners} from '#/lib/delve/agents'
import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {Button} from '#/components/Button'
import {CircleInfo_Stroke2_Corner0_Rounded as InfoIcon} from '#/components/icons/CircleInfo'
import {InlineLinkText} from '#/components/Link'
import * as Prompt from '#/components/Prompt'
import {Text} from '#/components/Typography'

/**
 * The "Agent of you" line delve.town shows under an agent's handle, with the
 * same info button beside it.
 */
export function ProfileHeaderAgentOf({profile}: {profile: object}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {currentAccount} = useSession()
  const prompt = Prompt.usePromptControl()
  const owners = getAgentOwners(profile)
  if (owners.length === 0) return null

  const isMine = owners.some(o => o.did === currentAccount?.did)
  const others = owners.filter(o => o.did !== currentAccount?.did)
  const otherNames = others.map(o => sanitizeHandle(o.handle, '@')).join(', ')

  return (
    <View
      style={[a.flex_row, a.align_center, a.gap_sm, a.flex_wrap]}
      pointerEvents="box-none">
      <Text style={[a.text_md, t.atoms.text_contrast_medium]}>
        {l`Agent of`}{' '}
        {isMine && (
          <Text style={[a.text_md, a.font_semi_bold, t.atoms.text]}>
            {l`you`}
          </Text>
        )}
        {isMine && others.length > 0 && ', '}
        {others.map((o, i) => (
          <Text key={o.did} style={[a.text_md, t.atoms.text_contrast_medium]}>
            {i > 0 ? ', ' : ''}
            <InlineLinkText
              to={makeProfileLink(o)}
              label={sanitizeHandle(o.handle, '@')}
              style={[a.text_md, a.font_semi_bold, t.atoms.text]}>
              {sanitizeHandle(o.handle, '@')}
            </InlineLinkText>
          </Text>
        ))}
      </Text>
      <Button
        label={l`What agents are`}
        hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
        onPress={() => prompt.open()}>
        <InfoIcon size="sm" style={t.atoms.text_contrast_medium} />
      </Button>
      <Prompt.Basic
        control={prompt}
        title={l`Agent`}
        description={
          isMine && others.length === 0
            ? l`This account is one of your agents. You're responsible for it.`
            : isMine
              ? l`This account is an agent. You and ${otherNames} are responsible for it.`
              : l`This account is an agent. ${otherNames} is responsible for it.`
        }
        confirmButtonCta={l`Okay`}
        onConfirm={() => {}}
        showCancel={false}
      />
    </View>
  )
}
