import assert from 'node:assert/strict'
import test from 'node:test'
import { replacedEdits } from '../src/replaced.js'

/** A client of rs.js and the localStorage of a browser, in memory. */
function setup() {
  const saved = {}, kept = {}
  let change
  const client = {
    base: '/contacts/',
    on: (_, handler) => { change = handler },
    storeObject: async (_, path, value) => { saved[path] = value },
    remove: async (path) => { saved[path] = undefined }
  }
  const disk = {
    getItem: (key) => kept[key] ?? null,
    setItem: (key, value) => { kept[key] = value },
    removeItem: (key) => { delete kept[key] }
  }
  const open = () => replacedEdits(client, { type: 'contact', folder: 'items/', fields: ({ fn, note }) => ({ Name: fn, Note: note }), disk })
  return { saved, kept, open, emit: (event) => change({ origin: 'conflict', relativePath: 'items/a', ...event }) }
}
const ada = { fn: 'Ada', note: '' }

test('an edit that was replaced can be saved again, also after a reload', async () => {
  const { saved, kept, open, emit } = setup()
  open()
  emit({ oldValue: { ...ada, note: 'mine' }, newValue: { ...ada, note: 'theirs' } })
  const replaced = open()
  assert.deepEqual(replaced.list().map(({ path, changes }) => ({ path, changes })),
    [{ path: 'items/a', changes: [{ label: 'Note', mine: 'mine', now: 'theirs' }] }])
  await replaced.restore('items/a')
  assert.deepEqual(saved, { 'items/a': { ...ada, note: 'mine' } })
  assert.deepEqual(replaced.list(), [])
  assert.deepEqual(kept, {})
})

test('an edit of a contact that another device removed can be saved again', async () => {
  const { saved, open, emit } = setup()
  const replaced = open()
  emit({ oldValue: ada, newValue: false })
  assert.equal(replaced.list()[0].now, null)
  await replaced.restore('items/a')
  assert.deepEqual(saved, { 'items/a': ada })
})

test('a contact that was removed here can be removed again', async () => {
  const { saved, open, emit } = setup()
  const replaced = open()
  emit({ oldValue: false, newValue: ada })
  assert.equal(replaced.list()[0].mine, null)
  await replaced.restore('items/a')
  assert.deepEqual(saved, { 'items/a': undefined })
})

test('other changes, and the same change on both devices, are not mentioned', () => {
  const { open, emit } = setup()
  const replaced = open()
  emit({ origin: 'remote', oldValue: ada, newValue: { ...ada, note: 'theirs' } })
  emit({ relativePath: 'elsewhere/a', oldValue: ada, newValue: false })
  emit({ oldValue: ada, newValue: { ...ada } })
  emit({ relativePath: 'items/b', oldValue: false, newValue: false })
  assert.deepEqual(replaced.list(), [])
})
