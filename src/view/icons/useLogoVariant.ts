export type LogoVariant = 'default' | 'kawaii'

/**
 * Delvetown always shows its bat. Bluesky's kawaii butterfly is not used, so
 * the kawaii setting no longer changes the logo.
 */
export function useLogoVariant(_allowVariants = true): LogoVariant {
  return 'default'
}
