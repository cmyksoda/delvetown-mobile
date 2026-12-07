import {forwardRef} from 'react'
import {type TextProps} from 'react-native'
import Svg, {Path, type PathProps, type SvgProps} from 'react-native-svg'

import {BAT_HEIGHT, BAT_PATH, BAT_VIEWBOX, BAT_WIDTH} from '#/lib/delve/batLogo'
import {flatten, useTheme} from '#/alf'

const ratio = BAT_HEIGHT / BAT_WIDTH

type Props = {
  /** Kept for callers; Delvetown always shows the bat. */
  allowVariants?: boolean
  /** 'sky' was Bluesky's gradient; it now means Delvetown's sage. */
  fill?: PathProps['fill']
  style?: TextProps['style']
} & Omit<SvgProps, 'style'>

/** Delvetown's bat logo, sized by its width (32 by default). */
export const Logo = forwardRef(function LogoImpl(props: Props, ref) {
  const t = useTheme()
  const {allowVariants: _allowVariants, fill, ...rest} = props
  const styles = flatten(props.style)
  const _fill =
    fill && fill !== 'sky' ? fill : styles?.color || t.palette.primary_500
  // @ts-expect-error it's fiiiiine
  const size = parseInt(rest.width || 32, 10)

  return (
    <Svg
      fill="none"
      // @ts-expect-error it's fiiiiine
      ref={ref}
      viewBox={BAT_VIEWBOX}
      {...rest}
      style={[{width: size, height: size * ratio}, styles]}>
      <Path fill={_fill} d={BAT_PATH} />
    </Svg>
  )
})
