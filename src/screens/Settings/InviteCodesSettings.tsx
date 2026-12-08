import {useMemo} from 'react'
import {View} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {
  formatInviteUseDate,
  isInviteCodeUsable,
  sortInviteCodes,
  type TownInviteCode,
} from '#/lib/delve/invitations'
import {type CommonNavigatorParams} from '#/lib/routes/types'
import {cleanError} from '#/lib/strings/errors'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useTownInviteCodesQuery} from '#/state/queries/delve-town'
import {useProfilesQuery} from '#/state/queries/profile'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {Clipboard_Stroke2_Corner2_Rounded as ClipboardIcon} from '#/components/icons/Clipboard'
import * as Layout from '#/components/Layout'
import {InlineLinkText} from '#/components/Link'
import {Loader} from '#/components/Loader'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'

type Props = NativeStackScreenProps<
  CommonNavigatorParams,
  'InviteCodesSettings'
>

/**
 * Delvetown's Town invite codes, as on delve.town's Invite codes page: codes
 * that can still be given out, each with a Copy button, then used codes struck
 * through with who used them and when.
 */
export function InviteCodesSettingsScreen({}: Props) {
  const t = useTheme()
  const {data: codes, isLoading, error} = useTownInviteCodesQuery()
  const sorted = useMemo(() => sortInviteCodes(codes ?? []), [codes])

  const usedByDids = useMemo(() => {
    const dids = new Set<string>()
    for (const code of sorted) {
      for (const use of code.uses) dids.add(use.usedBy)
    }
    // getProfiles takes at most 25 accounts at a time
    return [...dids].slice(0, 25)
  }, [sorted])
  const {data: usedByProfiles} = useProfilesQuery({handles: usedByDids})
  const handleByDid = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of usedByProfiles?.profiles ?? []) map.set(p.did, p.handle)
    return map
  }, [usedByProfiles])

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Invite codes</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>
      <Layout.Content>
        <View style={[a.px_lg, a.pt_lg, a.pb_lg]}>
          <Admonition type="info">
            <Trans>
              These Town invite codes let someone join Delvetown by creating an
              account here, or with an account they already have elsewhere. A
              code may have one or more uses. Administrators decide who receives
              new codes.
            </Trans>
          </Admonition>
        </View>
        <View style={[a.border_t, t.atoms.border_contrast_low]} />
        <View style={[a.px_lg, a.pt_lg, a.gap_md]}>
          {isLoading ? (
            <View style={[a.py_xl, a.align_center]}>
              <Loader size="xl" />
            </View>
          ) : error ? (
            <Admonition type="error">
              <Trans>
                Couldn't load your invite codes. {cleanError(error)}
              </Trans>
            </Admonition>
          ) : sorted.length === 0 ? (
            <Text style={[a.text_md, t.atoms.text_contrast_medium, a.py_lg]}>
              <Trans>You don't have any invite codes right now.</Trans>
            </Text>
          ) : (
            sorted.map(code => (
              <InviteCodeRow
                key={code.code}
                code={code}
                handleByDid={handleByDid}
              />
            ))
          )}
        </View>
      </Layout.Content>
    </Layout.Screen>
  )
}

function InviteCodeRow({
  code,
  handleByDid,
}: {
  code: TownInviteCode
  handleByDid: Map<string, string>
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const usable = isInviteCodeUsable(code)

  const onCopy = () => {
    void Clipboard.setStringAsync(code.code)
    Toast.show(l`Copied to clipboard`, {type: 'success'})
  }

  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.gap_md,
        a.px_md,
        a.py_md,
        a.rounded_sm,
        a.border,
        t.atoms.bg_contrast_25,
        t.atoms.border_contrast_low,
      ]}>
      <View style={[a.flex_1, a.gap_2xs]}>
        {usable ? (
          <Text selectable style={[a.text_md, a.font_semi_bold]}>
            {code.code}
          </Text>
        ) : (
          <StruckCode>{code.code}</StruckCode>
        )}
        {code.uses.map(use => {
          const handle = handleByDid.get(use.usedBy)
          const who = handle ? (
            <InlineLinkText
              to={`/profile/${use.usedBy}`}
              label={sanitizeHandle(handle, '@')}
              style={[a.text_sm]}>
              {sanitizeHandle(handle, '@')}
            </InlineLinkText>
          ) : (
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {l`an account`}
            </Text>
          )
          const date = use.usedAt ? formatInviteUseDate(use.usedAt) : undefined
          return (
            <Text
              key={`${use.usedBy}-${use.usedAt ?? ''}`}
              style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {date ? (
                <Trans>
                  Used by {who} on {date}
                </Trans>
              ) : (
                <Trans>Used by {who}</Trans>
              )}
            </Text>
          )
        })}
      </View>
      {usable && (
        <Button
          label={l`Copy invite code`}
          size="small"
          color="primary"
          onPress={onCopy}>
          <ButtonIcon icon={ClipboardIcon} />
          <ButtonText>
            <Trans>Copy</Trans>
          </ButtonText>
        </Button>
      )}
    </View>
  )
}

/**
 * A used code, crossed out as delve.town crosses it out. Android's text
 * doesn't reliably draw `line-through` (it didn't on the 8:04 PM build), so
 * on native the line is drawn over the text instead.
 */
function StruckCode({children}: {children: string}) {
  const t = useTheme()
  const color = t.atoms.text_contrast_medium.color

  if (IS_WEB) {
    return (
      <Text
        style={[
          a.text_md,
          a.font_semi_bold,
          {color},
          {textDecorationLine: 'line-through', textDecorationColor: color},
        ]}>
        {children}
      </Text>
    )
  }

  return (
    <View style={[a.self_start, a.justify_center]}>
      <Text style={[a.text_md, a.font_semi_bold, {color}]}>{children}</Text>
      <View
        pointerEvents="none"
        style={[
          a.absolute,
          {left: 0, right: 0, top: '54%', height: 1.5, backgroundColor: color},
        ]}
      />
    </View>
  )
}
