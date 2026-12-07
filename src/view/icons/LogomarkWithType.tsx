import Svg, {G, Path, type PathProps, type SvgProps} from 'react-native-svg'

import {BAT_PATH, WORDMARK_PATH} from '#/lib/delve/batLogo'
import {useTheme} from '#/alf'

const ratio = 17 / 64

/** Delvetown's bat with the "Delvetown" wordmark beside it, sized by width. */
export function LogomarkWithType({
  fill,
  ...rest
}: {fill?: PathProps['fill']} & SvgProps) {
  const t = useTheme()
  const size = parseInt(`${rest.width || 32}`)
  const color = fill || t.atoms.text.color

  return (
    <Svg
      fill="none"
      viewBox="0 0 179.8 31"
      {...rest}
      width={size}
      height={Number(size) * ratio}>
      <G transform="scale(0.44863)">
        <Path fill={color} d={BAT_PATH} />
      </G>
      <G transform="translate(51.86 7.40) scale(0.42661)">
        <Path fill={color} d={WORDMARK_PATH} />
      </G>
    </Svg>
  )
}
