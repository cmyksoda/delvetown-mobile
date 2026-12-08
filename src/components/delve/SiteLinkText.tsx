import {type StyleProp, type TextStyle} from 'react-native'

import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {useTheme} from '#/alf'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'

/**
 * Inline link text for a delve.town web page the app has no screen for, such
 * as a policy. The app's links treat delve.town addresses as its own routes,
 * which for these would land on a screen that links back; this opens the
 * page itself instead: the in-app browser on a phone, the page on the web.
 */
export function SiteLinkText({
  url,
  children,
  label,
  style,
}: {
  url: string
  children: React.ReactNode
  label?: string
  style?: StyleProp<TextStyle>
}) {
  const t = useTheme()
  const openLink = useOpenLink()
  return (
    <Text
      role="link"
      accessibilityLabel={label}
      accessibilityHint=""
      style={[t.atoms.text_link, style]}
      onPress={() => {
        if (IS_WEB) {
          window.open(url, '_blank', 'noopener,noreferrer')
        } else {
          openLink(url, true)
        }
      }}>
      {children}
    </Text>
  )
}
