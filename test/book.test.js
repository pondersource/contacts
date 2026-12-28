import assert from 'node:assert/strict'
import test from 'node:test'
import { contactBook, toPod } from '../src/book.js'
import { webLink } from '../src/link.js'
import { parseVcf } from '../src/vcard.js'

const ada = { fn: 'Ada', emails: ['ada@example.org'], tels: [], webid: '', note: '' }

/** The module of storage.js, in memory. */
function ownStorage() {
  const items = new Map()
  return {
    items,
    list: async () => [...items.values()],
    save: async ({ id = 'own-' + (items.size + 1), ...contact }) => { items.set(id, { id, ...contact }) },
    remove: async (id) => { items.delete(id) }
  }
}

/** The address books of a Pod, in memory. */
function podBooks() {
  const records = {}
  const list = (items = []) => items.map((item, i) => ({ id: item.id || 'item-' + i + item.value, ...item }))
  const full = (r) => ({ ...r, emails: list(r.emails), phoneNumbers: list(r.phoneNumbers), webIds: list(r.webIds) })
  return {
    records,
    getAll: async () => structuredClone(records),
    get: async (id) => structuredClone(records[id]),
    create: async (record) => { const id = 'pod-' + (Object.keys(records).length + 1); records[id] = full(record); return id },
    update: async (id, changes) => structuredClone(records[id] = full({ ...records[id], ...changes })),
    delete: async (id) => { delete records[id] }
  }
}

const names = async (book) => (await book.list()).map((c) => c.fn)

test('contacts from before a Pod was connected stay next to those of the Pod, each in its own place', async () => {
  const own = ownStorage(), pod = podBooks(), book = contactBook(own)
  await book.save(ada)
  await pod.create({ name: 'Grace' })
  await book.open(pod)
  await book.save({ ...ada, fn: 'Mary' })
  assert.deepEqual(await names(book), ['Ada', 'Grace', 'Mary'])
  assert.equal(own.items.size, 1)

  const [first, grace, mary] = await book.list()
  await book.save({ ...first, fn: 'Ada L' }, first)
  await book.save({ ...grace, note: 'COBOL' }, grace)
  await book.remove(mary)
  assert.equal(own.items.get('own-1').fn, 'Ada L')
  assert.equal(pod.records['pod-1'].note, 'COBOL')
  assert.deepEqual(await names(book), ['Ada L', 'Grace'])

  await book.open(undefined)
  assert.deepEqual(await names(book), ['Ada L'])
  await assert.rejects(book.save(grace, grace), /Connect your Pod/)
})

test('a contact added while the Pod is being read goes to the Pod and is shown', async () => {
  const own = ownStorage(), pod = podBooks(), book = contactBook(own)
  const opening = book.open(pod)
  await book.save(ada)
  await opening
  assert.equal(own.items.size, 0)
  assert.deepEqual(await names(book), ['Ada'])
})

test('contacts of a Pod that was disconnected while it was read are not shown', async () => {
  const pod = podBooks(), book = contactBook(ownStorage())
  await pod.create({ name: 'Grace' })
  const opening = book.open(pod)
  await book.open(undefined)
  await opening
  assert.deepEqual(await names(book), [])
})

test('shows what the Pod has after a change that failed halfway', async () => {
  const pod = podBooks(), book = contactBook(ownStorage())
  await pod.create({ name: 'Grace' })
  await book.open(pod)
  const [grace] = await book.list(), { update } = pod
  pod.update = async (...change) => { await update(...change); throw Error('The contact was saved, but the lists were not') }
  await assert.rejects(book.save({ ...grace, fn: 'Grace H' }, grace), /was saved/)
  assert.deepEqual(await names(book), ['Grace H'])
})

test('changes only what the person changed, and keeps what the Pod knows about it', () => {
  const work = { id: '#1', value: 'a@work.example' }, home = { id: '#2', value: 'a@home.example' }
  const record = { name: 'Ada', emails: [work, home], phoneNumbers: [], webIds: [{ id: '#3', value: 'https://a.example/' }, { id: '#4', value: 'https://b.example/' }] }
  const before = { ...ada, record, emails: [work.value, home.value], webid: 'https://a.example/' }
  assert.deepEqual(toPod(before, before), {})
  assert.deepEqual(toPod({ ...before, emails: ['a@new.example', home.value] }, before), { emails: [{ id: '#1', value: 'a@new.example' }, home] })
  assert.deepEqual(toPod({ ...before, emails: [home.value] }, before), { emails: [home] })
  assert.deepEqual(toPod({ ...before, emails: [work.value, home.value, 'c@example.org'] }, before), { emails: [work, home, { value: 'c@example.org' }] })
  assert.deepEqual(toPod({ ...before, webid: '' }, before), { webIds: [{ id: '#4', value: 'https://b.example/' }] })
})

test('a contact without a name gets one in a Pod', () => {
  assert.equal(toPod({ ...ada, fn: '' }).name, 'ada@example.org')
})

test('only a web address becomes a link', () => {
  assert.equal(webLink('https://ada.example/card#me'), 'https://ada.example/card#me')
  for (const value of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'ada', '', undefined]) {
    assert.equal(webLink(value), '')
  }
})

test('reads the people in a vCard file', () => {
  const text = ['BEGIN:VCARD', 'FN:Ada Lovelace', 'item1.EMAIL;type=INTERNET:ada@example', ' .org', 'TEL;VALUE=uri:tel:+44-20',
    'NOTE:first\\nsecond\\, long', 'END:VCARD', 'BEGIN:VCARD', 'N:Hopper;Grace;;;', 'END:VCARD', 'BEGIN:VCARD', 'END:VCARD'].join('\r\n')
  assert.deepEqual(parseVcf(text), [
    { fn: 'Ada Lovelace', emails: ['ada@example.org'], tels: ['+44-20'], note: 'first\nsecond, long' },
    { fn: 'Grace Hopper', emails: [], tels: [], note: '' }
  ])
})
