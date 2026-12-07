export function parseLinkingUrl(url: string): URL {
  /*
   * Hack: add a third slash to app scheme urls (delvetown://, and bluesky://
   * from older links) so that `URL.host` is empty and `URL.pathname` has the
   * full path.
   */
  for (const scheme of ['delvetown://', 'bluesky://']) {
    if (url.startsWith(scheme) && !url.startsWith(`${scheme}/`)) {
      url = url.replace(scheme, `${scheme}/`)
    }
  }
  return new URL(url)
}
