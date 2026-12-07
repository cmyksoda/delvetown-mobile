import Svg, {Path, type PathProps, type SvgProps} from 'react-native-svg'

import {
  WORDMARK_HEIGHT,
  WORDMARK_PATH,
  WORDMARK_VIEWBOX,
  WORDMARK_WIDTH,
} from '#/lib/delve/batLogo'
import {usePalette} from '#/lib/hooks/usePalette'

const ratio = WORDMARK_HEIGHT / WORDMARK_WIDTH

/** The "Delvetown" wordmark, sized by its width. */
export function Logotype({
  fill,
  ...rest
}: {fill?: PathProps['fill']} & SvgProps) {
  const pal = usePalette('default')
  // @ts-expect-error it's fiiiiine
  const size = parseInt(rest.width || 32)

  return (
    <Svg
      fill="none"
      viewBox={WORDMARK_VIEWBOX}
      {...rest}
      width={size}
      height={Number(size) * ratio}>
      <Path fill={fill || pal.text.color} d={WORDMARK_PATH} />
    </Svg>
  )
}
