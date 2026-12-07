import {
  createThemes,
  DEFAULT_PALETTE,
  DEFAULT_SUBDUED_PALETTE,
  type Palette,
} from '@bsky.app/alf'

/**
 * Delvetown's look, matched to delve.town in light and dark mode: cream
 * (#F4ECE0) and near-black (#14130A), olive for secondary text and icons,
 * and a sage accent (#708B7D). The dark themes are the same scale read
 * backwards, which is how delve.town's own dark mode is built, so one scale
 * gives both.
 */
const DELVE_SAGE = {
  primary_25: '#F3F6F4',
  primary_50: '#E6EDE9',
  primary_100: '#D3DED8',
  primary_200: '#BECDC5',
  primary_300: '#A9BBB1',
  primary_400: '#94A99E', // links in dark mode
  primary_500: '#708B7D', // the accent: buttons, tab underline, links
  primary_600: '#5E796B',
  primary_700: '#4C5E55',
  primary_800: '#3F5348',
  primary_900: '#324138',
  primary_950: '#25302A',
  primary_975: '#1C241F',
} satisfies Partial<Palette>

/**
 * Each step marked "delve.town" was sampled from its light and dark mode;
 * the rest are blended between them.
 */
const DELVE_CREAM = {
  contrast_0: '#F4ECE0', // delve.town: light background, dark text
  contrast_25: '#EFE6D7',
  contrast_50: '#EAE1D0',
  contrast_100: '#E2D7C2', // delve.town: light dividers
  contrast_200: '#D5C6A8',
  contrast_300: '#C8B68D', // delve.town: dark secondary text
  contrast_400: '#BAA56F', // delve.town: dark header icons
  contrast_500: '#A28F57', // delve.town: post icons, both modes
  contrast_600: '#897A4A', // delve.town: light header icons
  contrast_700: '#71663D', // delve.town: light secondary text
  contrast_800: '#5E5532', // delve.town: dark thread lines
  contrast_900: '#4A4428', // delve.town: dark dividers
  contrast_950: '#2F2C19',
  contrast_975: '#222012',
  contrast_1000: '#14130A', // delve.town: light text, dark background
} satisfies Partial<Palette>

const DELVE_PALETTE: Palette = {
  ...DEFAULT_PALETTE,
  ...DELVE_CREAM,
  ...DELVE_SAGE,
}

/**
 * The dim theme: the same, with a softer dark end. delve.town's Dim, read
 * from its pages: background #1F1E12, raised controls #3B3720, dividers as
 * in Dark.
 */
const DELVE_SUBDUED_PALETTE: Palette = {
  ...DEFAULT_SUBDUED_PALETTE,
  ...DELVE_CREAM,
  contrast_950: '#3B3720',
  contrast_975: '#2D2A19',
  contrast_1000: '#1F1E12',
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
