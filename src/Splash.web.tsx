/*
 * This is a reimplementation of what exists in our HTML template files
 * already. Once the React tree mounts, this is what gets rendered first, until
 * the app is ready to go.
 */

import {useEffect, useRef, useState} from 'react'
import Svg, {Path} from 'react-native-svg'

import {BAT_HEIGHT, BAT_PATH, BAT_VIEWBOX, BAT_WIDTH} from '#/lib/delve/batLogo'
import {atoms as a, flattenToCSS} from '#/alf'

const size = 100
const ratio = BAT_HEIGHT / BAT_WIDTH

/**
 * delve.town's loading-screen colours, as in public/index.html: the theme the
 * app last used, or the device's light or dark mode before it has one.
 */
function getSplashColors() {
  let theme: string | null = null
  try {
    theme = window.localStorage.getItem('ALF_THEME')
  } catch {}
  const isDark = theme
    ? theme !== 'light'
    : window.matchMedia('(prefers-color-scheme: dark)').matches
  return isDark
    ? {background: '#14130a', bat: '#424f44'}
    : {background: '#f4ece0', bat: '#708b7d'}
}

export function Splash({
  isReady,
  children,
}: React.PropsWithChildren<{
  isReady: boolean
}>) {
  const [isAnimationComplete, setIsAnimationComplete] = useState(false)
  const [splashColors] = useState(getSplashColors)
  const splashRef = useRef<HTMLDivElement>(null)

  // hide the static one that's baked into the HTML - gets replaced by our React version below
  useEffect(() => {
    // double rAF ensures that the React version gets painted first
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const splash = document.getElementById('splash')
        if (splash) {
          splash.remove()
        }
      })
    })
  }, [])

  // when ready, we fade/scale out
  useEffect(() => {
    if (!isReady) return

    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    const node = splashRef.current
    if (!node || reduceMotion) {
      setIsAnimationComplete(true)
      return
    }

    const animation = node.animate(
      [
        {opacity: 1, transform: 'scale(1)'},
        {opacity: 0, transform: 'scale(1.5)'},
      ],
      {
        duration: 300,
        easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)',
        fill: 'forwards',
      },
    )
    animation.onfinish = () => setIsAnimationComplete(true)

    return () => {
      animation.cancel()
    }
  }, [isReady])

  return (
    <>
      {isReady && children}

      {!isAnimationComplete && (
        <div
          ref={splashRef}
          style={flattenToCSS([
            a.fixed,
            a.inset_0,
            a.flex,
            a.align_center,
            a.justify_center,
            // to compensate for the `top: -50px` below
            {transformOrigin: 'center calc(50% - 50px)'},
            // delve.town's loading screen
            {backgroundColor: splashColors.background},
          ])}>
          {/* Delvetown's bat, as in public/index.html */}
          <Svg
            fill="none"
            viewBox={BAT_VIEWBOX}
            style={[a.relative, {width: size, height: size * ratio, top: -50}]}>
            <Path fill={splashColors.bat} d={BAT_PATH} />
          </Svg>
        </div>
      )}
    </>
  )
}
