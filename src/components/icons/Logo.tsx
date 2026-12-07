import Svg, {G, Path} from 'react-native-svg'

import {BAT_PATH, WORDMARK_PATH} from '#/lib/delve/batLogo'
import {type Props, useCommonSVGProps} from './common'

/** Delvetown's bat with the "Delvetown" wordmark beside it. */
export function Full(
  props: Omit<Props, 'fill' | 'size' | 'height'> & {
    markFill?: Props['fill']
    textFill?: Props['fill']
  },
) {
  const {fill, width, height, viewBox, style, gradient, ...rest} =
    useCommonSVGProps(props, '0 0 179.8 31')

  return (
    <Svg
      fill="none"
      {...rest}
      viewBox={viewBox}
      width={width}
      height={height}
      style={[style]}>
      {gradient}
      <G transform="scale(0.44863)">
        <Path fill={props.markFill ?? fill} d={BAT_PATH} />
      </G>
      <G transform="translate(51.86 7.40) scale(0.42661)">
        <Path fill={props.textFill ?? fill} d={WORDMARK_PATH} />
      </G>
    </Svg>
  )
}
