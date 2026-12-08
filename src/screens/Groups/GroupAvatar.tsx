import {View} from 'react-native'

import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a} from '#/alf'
import {Group3_Stroke2_Corner0_Rounded as GroupIcon} from '#/components/icons/Group3'

/** The sage delve.town gives a group with no picture of its own. */
const GROUP_SAGE = '#708B7D'

/**
 * A group's picture: its own where it has one, otherwise a sage square with
 * a people icon, as on delve.town's Groups page.
 */
export function GroupAvatar({size, avatar}: {size: number; avatar?: string}) {
  if (avatar) {
    return <UserAvatar type="algo" size={size} avatar={avatar} />
  }
  return (
    <View
      accessible={false}
      style={[
        a.align_center,
        a.justify_center,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size / 5),
          backgroundColor: GROUP_SAGE,
        },
      ]}>
      <GroupIcon width={Math.round(size * 0.55)} fill="#FFFFFF" />
    </View>
  )
}
