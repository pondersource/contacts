// The people in a .vcf file.

const plain = (text) => text.replace(/\\([nN,;\\])/g, (_, c) => (/n/i.test(c) ? '\n' : c))

export function parseVcf(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n') // unfold continuations
  const cards = []
  let cur = null
  for (const line of lines) {
    const u = line.trim()
    if (/^BEGIN:VCARD$/i.test(u)) cur = { fn: '', emails: [], tels: [], note: '' }
    else if (/^END:VCARD$/i.test(u)) { if (cur) cards.push(cur); cur = null }
    else if (cur) {
      const idx = line.indexOf(':')
      if (idx < 0) continue
      // Apple writes `item1.EMAIL;type=INTERNET:`.
      const key = line.slice(0, idx).split(';')[0].split('.').pop().toUpperCase()
      const val = line.slice(idx + 1).trim()
      if (!val) continue
      if (key === 'FN') cur.fn = plain(val)
      else if (key === 'N' && !cur.fn) cur.fn = val.split(';').filter(Boolean).reverse().map(plain).join(' ').trim()
      else if (key === 'EMAIL') cur.emails.push(val.replace(/^mailto:/i, ''))
      else if (key === 'TEL') cur.tels.push(val.replace(/^tel:/i, ''))
      else if (key === 'NOTE') cur.note = plain(val)
    }
  }
  return cards.filter((c) => c.fn || c.emails.length || c.tels.length)
}
