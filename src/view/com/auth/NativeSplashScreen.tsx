import {View} from 'react-native'
import Animated, {FadeIn, FadeOut} from 'react-native-reanimated'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'
import {Trans} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {Logo} from '#/view/icons/Logo'
import {Logotype} from '#/view/icons/Logotype'
import {atoms as a, useBreakpoints, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'

/**
 * The signed-out welcome screen: Delvetown's bat and name on the theme's own
 * background, with the two ways in underneath.
 */
export function NativeSplashScreen({
  onPressSignin,
  onPressCreateAccount,
}: {
  onPressSignin: () => void
  onPressCreateAccount: () => void
}) {
  const t = useTheme()
  const {gtPhone} = useBreakpoints()
  const {_} = useLingui()
  const isDarkMode = t.name !== 'light'
  const logoFill = isDarkMode ? t.palette.primary_300 : t.palette.primary_500

  const haptics = useHaptics()

  return (
    <View style={[a.flex_1, t.atoms.bg]}>
      <Animated.View
        entering={FadeIn.duration(90)}
        exiting={FadeOut.duration(90)}
        style={[a.flex_1]}>
        <View style={[a.flex_1]} />

        <View style={[a.justify_center, a.align_center, a.gap_xl]}>
          <Logo width={132} fill={logoFill} />
          <Logotype width={200} fill={t.atoms.text.color} />
        </View>

        <View style={[a.flex_1]} />

        <View
          testID="signinOrCreateAccount"
          style={[
            a.px_5xl,
            a.gap_md,
            a.pb_xl,
            gtPhone && [a.w_full, a.self_center, {maxWidth: 600}],
          ]}>
          <Button
            testID="createAccountButton"
            onPress={() => {
              onPressCreateAccount()
              haptics.tap()
            }}
            label={_(msg`Create new account`)}
            accessibilityHint={_(
              msg`Opens flow to create a new Delvetown account`,
            )}
            size="large"
            color="primary">
            <ButtonText>
              <Trans>Create account</Trans>
            </ButtonText>
          </Button>

          <Button
            testID="signInButton"
            onPress={() => {
              onPressSignin()
              haptics.tap()
            }}
            label={_(msg`Sign in`)}
            accessibilityHint={_(
              msg`Opens flow to sign in to your existing Delvetown account`,
            )}
            size="large"
            color="secondary">
            <ButtonText>
              <Trans>Sign in</Trans>
            </ButtonText>
          </Button>
        </View>
      </Animated.View>
    </View>
  )
}
