/**
 * Color themes for the Invite Friends share sheet (APP-2142).
 *
 * Each theme has a light + dark pair. The QR halo / card border use the
 * matching primary color; the QR data uses qrPrimary; the avatar handle text
 * follows handleColor.
 */
export type InviteThemeKey =
  'dawn' | 'sunlight' | 'day' | 'dusk' | 'twilight' | 'night'

export type InviteThemeVariant = {
  /** QR data + eye color */
  qrPrimary: string
  /** Card top-to-bottom gradient start (top) */
  gradientFrom: string
  /** Card top-to-bottom gradient end (bottom) */
  gradientTo: string
  /** Card drop-shadow color (opaque hex; opacity handled separately) */
  shadowColor: string
  /** Handle label rendered under the QR (typically white) */
  handleColor: string
}

export type InviteTheme = {
  key: InviteThemeKey
  /** Color shown in the theme picker dot */
  swatch: string
  light: InviteThemeVariant
  dark: InviteThemeVariant
}

export const INVITE_THEME_KEYS: readonly InviteThemeKey[] = [
  'dawn',
  'sunlight',
  'day',
  'dusk',
  'twilight',
  'night',
] as const

export const INVITE_THEMES: Record<InviteThemeKey, InviteTheme> = {
  dawn: {
    key: 'dawn',
    swatch: '#ff6dbe',
    light: {
      qrPrimary: '#ff6dbe',
      gradientFrom: '#a8ccff',
      gradientTo: '#ff6dbe',
      shadowColor: '#ff6dbe',
      handleColor: '#ffffff',
    },
    dark: {
      qrPrimary: '#ff6dbe',
      gradientFrom: '#a8ccff',
      gradientTo: '#ff6dbe',
      shadowColor: '#ff6dbe',
      handleColor: '#ffffff',
    },
  },
  sunlight: {
    key: 'sunlight',
    swatch: '#ff8159',
    light: {
      qrPrimary: '#ff8159',
      gradientFrom: '#ffc785',
      gradientTo: '#ff8159',
      shadowColor: '#ff8159',
      handleColor: '#ffffff',
    },
    dark: {
      qrPrimary: '#ff8159',
      gradientFrom: '#ffc785',
      gradientTo: '#ff8159',
      shadowColor: '#ff8159',
      handleColor: '#ffffff',
    },
  },
  // Delvetown: the town's sage, where Bluesky had its blue.
  day: {
    key: 'day',
    swatch: '#708B7D',
    light: {
      qrPrimary: '#4C5E55',
      gradientFrom: '#5E796B',
      gradientTo: '#A9BBB1',
      shadowColor: '#5E796B',
      handleColor: '#ffffff',
    },
    dark: {
      qrPrimary: '#4C5E55',
      gradientFrom: '#5E796B',
      gradientTo: '#A9BBB1',
      shadowColor: '#5E796B',
      handleColor: '#ffffff',
    },
  },
  dusk: {
    key: 'dusk',
    swatch: '#f88f47',
    light: {
      qrPrimary: '#f88f47',
      gradientFrom: '#f88f47',
      gradientTo: '#b15aa2',
      shadowColor: '#f88f47',
      handleColor: '#ffffff',
    },
    dark: {
      qrPrimary: '#f88f47',
      gradientFrom: '#f88f47',
      gradientTo: '#b15aa2',
      shadowColor: '#f88f47',
      handleColor: '#ffffff',
    },
  },
  twilight: {
    key: 'twilight',
    swatch: '#8b60f7',
    light: {
      qrPrimary: '#8b60f7',
      gradientFrom: '#8ec1ff',
      gradientTo: '#8b60f7',
      shadowColor: '#8b60f7',
      handleColor: '#ffffff',
    },
    dark: {
      qrPrimary: '#8b60f7',
      gradientFrom: '#8ec1ff',
      gradientTo: '#8b60f7',
      shadowColor: '#8b60f7',
      handleColor: '#ffffff',
    },
  },
  // Delvetown: the town's dark sage, where Bluesky had its navy.
  night: {
    key: 'night',
    swatch: '#3F5348',
    light: {
      qrPrimary: '#3F5348',
      gradientFrom: '#3F5348',
      gradientTo: '#1C241F',
      shadowColor: '#1C241F',
      handleColor: '#ffffff',
    },
    dark: {
      qrPrimary: '#3F5348',
      gradientFrom: '#3F5348',
      gradientTo: '#1C241F',
      shadowColor: '#1C241F',
      handleColor: '#ffffff',
    },
  },
}

export function getInviteTheme(key: InviteThemeKey): InviteTheme {
  return INVITE_THEMES[key] ?? INVITE_THEMES.day
}
