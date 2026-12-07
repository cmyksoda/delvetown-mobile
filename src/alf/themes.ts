import {
  createThemes,
  DEFAULT_PALETTE,
  DEFAULT_SUBDUED_PALETTE,
  type Palette,
} from '@bsky.app/alf'

/**
 * Delvetown's look: warm cream and olive neutrals with a sage accent, in
 * place of Bluesky's blue-grey and blue. The dark themes are the same scale
 * read backwards, so `contrast_1000` is the dark background.
 */
const DELVE_SAGE = {
  primary_25: '#F3F6F4',
  primary_50: '#E6EDE9',
  primary_100: '#CDDBD3',
  primary_200: '#ADC3B7',
  primary_300: '#8EAA9B',
  primary_400: '#749082',
  primary_500: '#5E796B',
  primary_600: '#4E6659',
  primary_700: '#3F5348',
  primary_800: '#324138',
  primary_900: '#25302A',
  primary_950: '#1C241F',
  primary_975: '#141A16',
} satisfies Partial<Palette>

const DELVE_CREAM = {
  contrast_0: '#F5EEE4',
  contrast_25: '#EFE7DB',
  contrast_50: '#E9E0D2',
  contrast_100: '#DDD2C1',
  contrast_200: '#CBBEA9',
  contrast_300: '#B6A88F',
  contrast_400: '#9B8D72',
  contrast_500: '#7F7256',
  contrast_600: '#675C45',
  contrast_700: '#524936',
  contrast_800: '#3F3A2D',
  contrast_900: '#302D24',
  contrast_950: '#2A2922',
  contrast_975: '#24241E',
  contrast_1000: '#1D1E19',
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
