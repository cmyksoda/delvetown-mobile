import {View} from 'react-native'
import Svg, {Path} from 'react-native-svg'

import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a} from '#/alf'

/** The sage delve.town gives a group with no picture of its own. */
const GROUP_SAGE = '#708B7D'

/**
 * delve.town's filled group mark: one person in front, two half behind. Drawn
 * here so the shapes match the site's, not an outline icon's.
 */
const GROUP_MARK =
  'M12 1A3.67 3.67 0 1 1 12 8.34A3.67 3.67 0 1 1 12 1Z' +
  'M3.5 5.66A2.67 2.67 0 1 1 3.5 11A2.67 2.67 0 1 1 3.5 5.66Z' +
  'M20.5 5.66A2.67 2.67 0 1 1 20.5 11A2.67 2.67 0 1 1 20.5 5.66Z' +
  'M5 17.5C5 14.2 8.1 12 12 12S19 14.2 19 17.5V21A2 2 0 0 1 17 23H7A2 2 0 0 1 5 21Z' +
  'M0 18.3C0 16.4 1.6 15 3.7 15C4.3 15 4.8 15.1 5.3 15.3C5.1 15.9 5 16.7 5 17.5V19.3H1A1 1 0 0 1 0 18.3Z' +
  'M24 18.3C24 16.4 22.4 15 20.3 15C19.7 15 19.2 15.1 18.7 15.3C18.9 15.9 19 16.7 19 17.5V19.3H23A1 1 0 0 0 24 18.3Z'

/**
 * A group's picture: its own where it has one, otherwise a sage square with
 * the filled group mark, as on delve.town.
 */
export function GroupAvatar({size, avatar}: {size: number; avatar?: string}) {
  if (avatar) {
    return <UserAvatar type="algo" size={size} avatar={avatar} />
  }
  const mark = Math.round(size * 0.6)
  return (
    <View
      accessible={false}
      style={[
        a.align_center,
        a.justify_center,
        {
          width: size,
          height: size,
          borderRadius: Math.max(4, Math.round(size / 10)),
          backgroundColor: GROUP_SAGE,
        },
      ]}>
      <Svg width={mark} height={mark} viewBox="0 0 24 24">
        <Path d={GROUP_MARK} fill="#FFFFFF" />
      </Svg>
    </View>
  )
}
