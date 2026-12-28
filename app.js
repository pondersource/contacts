// contacts — an address book in the storage the person connects, or in this
// browser as long as they connect none. On Solid it also shows and changes the
// address books in the Pod (src/book.js).
//
// List / search / add / edit / remove. Import from the device address book via
// the Contact Picker API (Chrome / Samsung Internet on Android), or from a .vcf
// file anywhere.
import RemoteStorage from 'remotestoragejs'
import Widget from 'remotestorage-widget'
import { contactBook } from './src/book.js'
import { contactsModule } from './src/storage.js'
import { replacedNotices } from './src/replaced.js'
import { parseVcf } from './src/vcard.js'
import { webLink } from './src/link.js'

const appEl = document.getElementById('app')

const pickerSupported = ('contacts' in navigator) && ('ContactsManager' in window)

// --- storage ---
// The build of our Pages workflow has Atomic's SDK next to the app.
RemoteStorage.Atomic.loadSDK = () => import(new URL('atomic-sdk/index.mjs', document.baseURI).href)

const remoteStorage = new RemoteStorage({ modules: [contactsModule] })
remoteStorage.access.claim('contacts', 'rw')
// Not all of /contacts/, where a Solid Pod can have its address book.
remoteStorage.caching.enable('/contacts/items/')
// Public ids of the Ponder Source apps, no secrets. Each provider has to know
// the address of this app before its login works.
remoteStorage.setApiKeys({
  googledrive: '682507954614-erhifm4fj4dt7ft6duto0smcp54fmi6i.apps.googleusercontent.com',
  dropbox: 'gaezgoax9khjilj',
  onedrive: '580dcb92-f05e-4ec9-ac33-48f005b8bd01'
})
new Widget(remoteStorage, { solidProviders: { allowAnyProvider: true } }).attach('storage')

const book = contactBook(remoteStorage.contacts)
let podNote = ''
let opened = 0

async function openPod() {
  const turn = ++opened
  const session = remoteStorage.backend === 'solid' && remoteStorage.solid.getSession()
  const root = session && remoteStorage.solid.getPodURL()
  let unreadable = 0
  podNote = root ? 'Reading the address books in your Pod…' : ''
  const reading = book.open(root ? remoteStorage.contacts.pod({
    fetch: session.fetch.bind(session), webId: session.info.webId, root,
    onUnreadable: (address, error) => { unreadable++; console.warn('Skipped ' + address + ': ' + error.message) }
  }) : undefined)
  await refresh()
  let note = ''
  try {
    await reading
    if (unreadable) note = `${unreadable} ${unreadable === 1 ? 'contact' : 'contacts'} in your Pod could not be read.`
  } catch (err) { note = 'The address books in your Pod could not be read: ' + (err.message || err) }
  // Another storage may be connected by now.
  if (turn !== opened) return
  podNote = note
  await refresh()
}

// --- imports ---
async function importFromDevice() {
  let props = ['name', 'email', 'tel']
  try {
    const avail = await navigator.contacts.getProperties()
    if (Array.isArray(avail) && avail.length) props = props.filter((p) => avail.includes(p))
  } catch { /* use defaults */ }
  const picked = await navigator.contacts.select(props.length ? props : ['name'], { multiple: true })
  let n = 0
  for (const c of picked) {
    const fn = (c.name && c.name[0]) || (c.email && c.email[0]) || (c.tel && c.tel[0]) || 'Unnamed'
    await book.save({ fn, emails: c.email || [], tels: c.tel || [] })
    n++
  }
  return n
}

async function importVcf(files) {
  let n = 0
  for (const file of files) {
    for (const c of parseVcf(await file.text())) {
      await book.save({ ...c, fn: c.fn || c.emails[0] || c.tels[0] })
      n++
    }
  }
  return n
}

// --- UI ---
function toast(msg) {
  let t = document.querySelector('.toast')
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t) }
  t.textContent = msg; t.classList.add('show')
  setTimeout(() => t.classList.remove('show'), 2400)
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

let CONTACTS = []
let FILTER = ''

function editor(existing) {
  const c = existing || { fn: '', emails: [], tels: [], note: '' }
  const wrap = document.createElement('div')
  wrap.className = 'editor'
  wrap.innerHTML = `
    <div class="card form">
      <input class="f-fn"    placeholder="Name"                         value="${esc(c.fn)}">
      <input class="f-email" placeholder="Emails (comma-separated)"     value="${esc((c.emails || []).join(', '))}">
      <input class="f-tel"   placeholder="Phones (comma-separated)"     value="${esc((c.tels || []).join(', '))}">
      <input class="f-webid" placeholder="WebID (https://…/profile/card#me)" value="${esc(c.webid || '')}">
      <textarea class="f-note" placeholder="Note" rows="2">${esc(c.note)}</textarea>
      <div class="form-actions">
        <button class="save">Save</button>
        <button class="cancel ghost">Cancel</button>
      </div>
    </div>`
  // A number can have a comma in it, so leave a list alone that did not change.
  const splitList = (v, old = []) => v === old.join(', ') ? old : v.split(',').map((s) => s.trim()).filter(Boolean)
  wrap.querySelector('.cancel').onclick = () => render()
  wrap.querySelector('.save').onclick = async (e) => {
    const data = {
      fn: wrap.querySelector('.f-fn').value.trim(),
      emails: splitList(wrap.querySelector('.f-email').value, c.emails),
      tels: splitList(wrap.querySelector('.f-tel').value, c.tels),
      webid: wrap.querySelector('.f-webid').value.trim(),
      note: wrap.querySelector('.f-note').value.trim()
    }
    if (!data.fn && !data.emails.length && !data.tels.length && !data.webid) { toast('Add a name, email, phone or WebID'); return }
    if (data.webid && data.webid !== c.webid && !webLink(data.webid)) { toast('Enter a WebID that starts with https://'); return }
    const button = e.currentTarget
    button.disabled = true
    try {
      await book.save(data, existing)
      toast(existing ? 'saved' : 'added')
      await render()
    } catch (err) { toast(String(err.message || err)); button.disabled = false }
  }
  return wrap
}

function contactCard(c) {
  const row = document.createElement('div')
  row.className = 'card contact'
  const initials = (c.fn || '?').split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  row.innerHTML = `
    <div class="avatar">${esc(initials || '?')}</div>
    <div class="who">
      <div class="name">${esc(c.fn || '(no name)')}</div>
      ${c.emails.map((e) => `<a class="line" href="mailto:${esc(e)}">${esc(e)}</a>`).join('')}
      ${c.tels.map((t) => `<a class="line" href="tel:${esc(t)}">${esc(t)}</a>`).join('')}
      ${c.webid ? `<a class="line webid" ${webLink(c.webid) ? `href="${esc(webLink(c.webid))}"` : ''} title="WebID">⬡ ${esc(c.webid)}</a>` : ''}
      ${c.note ? `<div class="line note">${esc(c.note)}</div>` : ''}
    </div>
    <div class="actions">
      <button class="edit ghost" title="Edit">Edit</button>
      <button class="del ghost danger" title="Remove">Remove</button>
    </div>`
  row.querySelector('.edit').onclick = () => { row.replaceWith(editor(c)) }
  row.querySelector('.del').onclick = async () => {
    if (!confirm(`Remove "${c.fn || 'this contact'}"?`)) return
    try { await book.remove(c); toast('removed'); await render() } catch (err) { toast(String(err.message || err)) }
  }
  return row
}

async function render() {
  CONTACTS = await book.list()

  appEl.innerHTML = ''
  const head = document.createElement('div')
  head.innerHTML = `
    <h1>Contacts</h1>
    <p class="sub" role="status"></p>
    <div class="toolbar">
      <button class="add">+ Add</button>
      ${pickerSupported ? '<button class="imp-dev ghost">Import from phone</button>' : ''}
      <button class="imp-vcf ghost">Import .vcf</button>
      <input class="search" type="search" placeholder="Search…" value="${esc(FILTER)}">
    </div>`
  appEl.appendChild(head)

  head.querySelector('.add').onclick = () => { head.after(editor(null)) }
  head.querySelector('.imp-vcf').onclick = () => document.getElementById('vcf').click()
  const dev = head.querySelector('.imp-dev')
  if (dev) dev.onclick = async () => {
    dev.disabled = true
    try { const n = await importFromDevice(); toast(`imported ${n}`); await render() }
    catch (err) { if (err && err.name !== 'AbortError') toast(String(err.message || err)); dev.disabled = false }
  }
  const search = head.querySelector('.search')
  search.oninput = () => { FILTER = search.value; paintList() }

  const notices = document.createElement('div')
  notices.className = 'notices'
  notices.setAttribute('role', 'alert')
  const list = document.createElement('div')
  list.className = 'list'
  appEl.append(notices, list)
  paintNotices()
  paintList()
}

/** Tells which edits were replaced by those of another device, and offers them back. */
function paintNotices() {
  const { replaced } = remoteStorage.contacts
  appEl.querySelector('.notices').replaceChildren(...replacedNotices(replaced.list(), {
    nameOf: (contact) => contact.fn || contact.emails?.[0] || contact.tels?.[0] || 'A contact',
    async restore(path) {
      try { await replaced.restore(path) } catch (err) { toast(String(err.message || err)) }
      await refresh()
    },
    forget(path) { replaced.forget(path); paintNotices() }
  }))
}

/** Shows changes from elsewhere, but not in the middle of an edit: `render` follows that. */
async function refresh() {
  if (!appEl.querySelector('.list')) return
  CONTACTS = await book.list()
  paintNotices()
  if (appEl.querySelector('.list .editor')) return
  paintList()
}

function paintList() {
  const list = appEl.querySelector('.list')
  if (!list) return
  appEl.querySelector('.sub').textContent = `${CONTACTS.length} ${CONTACTS.length === 1 ? 'contact' : 'contacts'} ` +
    `${remoteStorage.connected ? 'in your storage' : 'in this browser'}. ${podNote}`
  const q = FILTER.trim().toLowerCase()
  const shown = q
    ? CONTACTS.filter((c) => (c.fn + ' ' + c.emails.join(' ') + ' ' + c.tels.join(' ')).toLowerCase().includes(q))
    : CONTACTS
  list.innerHTML = ''
  if (!shown.length) {
    const empty = document.createElement('p')
    empty.className = 'muted'
    empty.textContent = CONTACTS.length ? 'No matches.' : 'No contacts yet — add one or import from your phone.'
    list.appendChild(empty)
    return
  }
  shown.forEach((c) => list.appendChild(contactCard(c)))
}

document.getElementById('vcf').addEventListener('change', async (e) => {
  const files = [...e.target.files]
  e.target.value = ''
  if (!files.length) return
  try { const n = await importVcf(files); toast(`imported ${n}`) }
  catch (err) { toast(String(err.message || err)) }
  await render()
})

let pending
remoteStorage.contacts.onChange(() => {
  clearTimeout(pending)
  // While a storage disconnects nothing can be read. `ready` follows.
  pending = setTimeout(() => refresh().catch((err) => console.warn(err)), 100)
})
remoteStorage.on('connected', openPod)
remoteStorage.on('disconnected', () => {
  opened++
  podNote = ''
  remoteStorage.contacts.replaced.clear()
  book.open(undefined)
})
// Also after disconnecting. By then rs.js still has to start its own part.
remoteStorage.on('ready', () => setTimeout(render))
