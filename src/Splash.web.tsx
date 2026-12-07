/*
 * This is a reimplementation of what exists in our HTML template files
 * already. Once the React tree mounts, this is what gets rendered first, until
 * the app is ready to go.
 */

import {useEffect, useRef, useState} from 'react'
import Svg, {Circle, Path, Rect} from 'react-native-svg'

import {atoms as a, flattenToCSS} from '#/alf'

const size = 100
const ratio = 121 / 124

export function Splash({
  isReady,
  children,
}: React.PropsWithChildren<{
  isReady: boolean
}>) {
  const [isAnimationComplete, setIsAnimationComplete] = useState(false)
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
          ])}>
          {/* a lantern in a cave mouth, as in public/index.html */}
          <Svg
            fill="none"
            viewBox="0 0 124 121"
            style={[a.relative, {width: size, height: size * ratio, top: -50}]}>
            <Path fill="#5E796B" d="M12 115V50a50 50 0 0 1 100 0v65Z" />
            <Path fill="#2E2A1C" d="M23 115V50a39 39 0 0 1 78 0v65Z" />
            <Circle
              cx={62}
              cy={53.4}
              r={5.85}
              fill="none"
              stroke="#B9832A"
              strokeWidth={2.6}
            />
            <Rect
              x={54.2}
              y={55}
              width={15.6}
              height={3.9}
              rx={1.5}
              fill="#B9832A"
            />
            <Circle cx={62} cy={70.3} r={13} fill="#B9832A" />
            <Circle cx={62} cy={72.8} r={5.46} fill="#E8BE6E" />
            <Rect
              x={0}
              y={109.5}
              width={124}
              height={11}
              rx={5.5}
              fill="#5E796B"
            />
          </Svg>
        </div>
      )}
    </>
  )
}
