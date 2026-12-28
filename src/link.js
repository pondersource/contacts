/** A WebID can come from anywhere, so only a web address becomes a link, never `javascript:`. */
export function webLink(value) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) ? url.href : ''
  } catch { return '' }
}
