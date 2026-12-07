import {
  createThemes,
  DEFAULT_PALETTE,
  DEFAULT_SUBDUED_PALETTE,
  type Palette,
} from '@bsky.app/alf'

/**
 * Delvetown's look, taken from delve.town: cream (#F4ECE0) with near-black
 * text (#14130A), olive for secondary text and icons, and a sage accent
 * (#708B7D). The dark themes are the same scale read backwards, so
 * `contrast_1000` is the dark background, as on delve.town.
 */
const DELVE_SAGE = {
  primary_25: '#F3F6F4',
  primary_50: '#E6EDE9',
  primary_100: '#CFDCD5',
  primary_200: '#B4C7BC',
  primary_300: '#9AB2A5',
  primary_400: '#849E90',
  primary_500: '#708B7D',
  primary_600: '#5E796B',
  primary_700: '#4E6659',
  primary_800: '#3F5348',
  primary_900: '#324138',
  primary_950: '#25302A',
  primary_975: '#1C241F',
} satisfies Partial<Palette>

/**
 * Sampled from delve.town: background (0), dividers (100), post icons (500),
 * handles and secondary text (700) and text (1000); the steps between are
 * blended.
 */
const DELVE_CREAM = {
  contrast_0: '#F4ECE0',
  contrast_25: '#F0E7D8',
  contrast_50: '#EBE2D1',
  contrast_100: '#E2D7C2',
  contrast_200: '#D2C5A7',
  contrast_300: '#C2B38C',
  contrast_400: '#B2A172',
  contrast_500: '#A28F57',
  contrast_600: '#8A7A4A',
  contrast_700: '#71663D',
  contrast_800: '#524A2C',
  contrast_900: '#332F1B',
  contrast_950: '#242112',
  contrast_975: '#1C1A0E',
  contrast_1000: '#14130A',
} satisfies Partial<Palette>

const DELVE_PALETTE: Palette = {
  ...DEFAULT_PALETTE,
  ...DELVE_CREAM,
  ...DELVE_SAGE,
}

/** The dim theme: the same, with a softer dark end. */
const DELVE_SUBDUED_PALETTE: Palette = {
  ...DEFAULT_SUBDUED_PALETTE,
  ...DELVE_CREAM,
  contrast_900: '#47453A',
  contrast_950: '#3E3D33',
  contrast_975: '#36362D',
  contrast_1000: '#2E2F27',
  ...DELVE_SAGE,
}

const DEFAULT_THEMES = createThemes({
  defaultPalette: DELVE_PALETTE,
  subduedPalette: DELVE_SUBDUED_PALETTE,
})

export const themes = {
  lightPalette: DEFAULT_THEMES.light.palette,
  darkPalette: DEFAULT_THEMES.dark.palette,
  dimPalette: DEFAULT_THEMES.dim.palette,
  light: DEFAULT_THEMES.light,
  dark: DEFAULT_THEMES.dark,
  dim: DEFAULT_THEMES.dim,
}

/**
 * @deprecated use ALF and access palette from `useTheme()`
 */
export const lightPalette = DEFAULT_THEMES.light.palette
/**
 * @deprecated use ALF and access palette from `useTheme()`
 */
export const darkPalette = DEFAULT_THEMES.dark.palette
/**
 * @deprecated use ALF and access palette from `useTheme()`
 */
export const dimPalette = DEFAULT_THEMES.dim.palette
/**
 * @deprecated use ALF and access theme from `useTheme()`
 */
export const light = DEFAULT_THEMES.light
/**
 * @deprecated use ALF and access theme from `useTheme()`
 */
export const dark = DEFAULT_THEMES.dark
/**
 * @deprecated use ALF and access theme from `useTheme()`
 */
export const dim = DEFAULT_THEMES.dim
