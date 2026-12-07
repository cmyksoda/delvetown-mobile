import Svg, {Path, type PathProps, type SvgProps} from 'react-native-svg'

import {BAT_HEIGHT, BAT_PATH, BAT_VIEWBOX, BAT_WIDTH} from '#/lib/delve/batLogo'
import {useTheme} from '#/alf'

const ratio = BAT_HEIGHT / BAT_WIDTH

/** Delvetown's bat on its own, sized by its width. */
export function Logomark({
  fill,
  ...rest
}: {fill?: PathProps['fill']} & SvgProps) {
  const t = useTheme()
  // @ts-expect-error it's fiiiiine
  const size = parseInt(rest.width || 32)

  return (
    <Svg
      fill="none"
      viewBox={BAT_VIEWBOX}
      {...rest}
      width={size}
      height={Number(size) * ratio}>
      <Path fill={fill || t.palette.primary_500} d={BAT_PATH} />
    </Svg>
  )
}
