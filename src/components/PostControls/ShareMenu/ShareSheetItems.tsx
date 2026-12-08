import {useMemo} from 'react'
import {AtUri} from '@atproto/syntax'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {makeProfileLink} from '#/lib/routes/links'
import {type NavigationProp} from '#/lib/routes/types'
import {simpleShareText} from '#/lib/sharing'
import {toShareUrl} from '#/lib/strings/url-helpers'
import {useProfileShadow} from '#/state/cache/profile-shadow'
import {precachePost} from '#/state/queries/post'
import {Clipboard_Stroke2_Corner2_Rounded as ClipboardIcon} from '#/components/icons/Clipboard'
import {Image_Stroke2_Corner2_Rounded as ImageIcon} from '#/components/icons/Image'
import * as Menu from '#/components/Menu'
import {INSTAGRAM_APPEARANCE} from '#/components/ShareDialog/SharePlatformIcon'
import {
  type ShareAction,
  type ShareAppTile,
} from '#/components/ShareDialog/ShareRow'
import {ShareSheetOuter} from '#/components/ShareDialog/ShareSheet'
import {type ShareSubject} from '#/components/ShareDialog/types'
import {useAnalytics} from '#/analytics'
import {
  useCanSharePostImage,
  useInstagramStoryAvailable,
} from '#/features/postImage'
import {useDevMode} from '#/storage/hooks/dev-mode'
import {isPostLoggedInOnly} from '../util'
import {type ShareMenuItemsProps} from './ShareMenuItems.types'

/**
 * The share sheet for a post. Delvetown leaves out Bluesky's Save tile here,
 * since the post's own bookmark button already saves it.
 */
export function ShareSheetItems({
  post,
  postNumbering,
  onShare,
}: ShareMenuItemsProps): React.ReactNode {
  const {t: l} = useLingui()
  const [devModeEnabled] = useDevMode()
  const queryClient = useQueryClient()
  const navigation = useNavigation<NavigationProp>()
  const ax = useAnalytics()

  const postUri = post.uri
  const postAuthor = useProfileShadow(post.author)

  const href = useMemo(() => {
    const urip = new AtUri(postUri)
    return makeProfileLink(postAuthor, 'post', urip.rkey)
  }, [postUri, postAuthor])

  const hideInPWI = isPostLoggedInOnly(post)

  const subject: ShareSubject = {
    type: 'post',
    uri: postUri,
    authorDid: postAuthor.did,
    url: toShareUrl(href),
    title: l({
      message: `Post by @${postAuthor.handle} on Delvetown`,
      comment: 'Prefilled subject line when sharing a post to email or Reddit',
    }),
    loggedInOnlyNotice: hideInPWI
      ? l`This post is only visible to logged-in users.`
      : undefined,
    chatEmbed: postUri,
  }

  const canShareImage = useCanSharePostImage(post)
  const canShareStory = useInstagramStoryAvailable({enabled: canShareImage})
  const openPostImage = (mode: 'story' | 'image') => {
    ax.metric('share:press:postImage', {
      uri: postUri,
      authorDid: postAuthor.did,
      mode,
    })
    onShare()
    navigation.navigate('PostImage', {
      name: postAuthor.did,
      rkey: new AtUri(postUri).rkey,
      mode,
      opThreadPostIndex: postNumbering?.opThreadPostIndex,
      opThreadPostCount: postNumbering?.opThreadPostCount,
    })
  }

  const appTiles: ShareAppTile[] = canShareStory
    ? [
        {
          id: 'instagramStory',
          label: l({
            message: 'Story',
            comment:
              'Share menu tile with the Instagram logo that shares the post to an Instagram story',
          }),
          accessibilityLabel: l`Share to Instagram Story`,
          appearance: INSTAGRAM_APPEARANCE,
          before: 'facebook',
          onPress: () => openPostImage('story'),
        },
      ]
    : []

  const imageActions: ShareAction[] = canShareImage
    ? [
        {
          id: 'shareAsImage',
          label: l({
            message: 'As image',
            comment:
              'Share menu item that turns the post into a picture to share or save',
          }),
          accessibilityLabel: l`Share as image`,
          icon: ImageIcon,
          onPress: () => openPostImage('image'),
        },
      ]
    : []

  const actions = imageActions

  const onShareATURI = () => {
    void simpleShareText(postUri)
  }

  const onShareAuthorDID = () => {
    void simpleShareText(postAuthor.did)
  }

  return (
    <ShareSheetOuter
      subject={subject}
      actions={actions}
      appTiles={appTiles}
      onShare={onShare}
      onBeforeSendToChat={() => precachePost(queryClient, postUri, post)}>
      {devModeEnabled && (
        <Menu.Group>
          <Menu.Item
            testID="postAtUriShareBtn"
            label={l`Share post at:// URI`}
            onPress={onShareATURI}>
            <Menu.ItemText>
              <Trans>Share post at:// URI</Trans>
            </Menu.ItemText>
            <Menu.ItemIcon icon={ClipboardIcon} position="right" />
          </Menu.Item>
          <Menu.Item
            testID="postAuthorDIDShareBtn"
            label={l`Share author DID`}
            onPress={onShareAuthorDID}>
            <Menu.ItemText>
              <Trans>Share author DID</Trans>
            </Menu.ItemText>
            <Menu.ItemIcon icon={ClipboardIcon} position="right" />
          </Menu.Item>
        </Menu.Group>
      )}
    </ShareSheetOuter>
  )
}
