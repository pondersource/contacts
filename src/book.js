// One list of contacts out of two places: the app's own storage, and the
// address books in a Solid Pod while one is connected. A contact stays where it
// is. A new one goes to the Pod if there is one.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** A contact of the Pod, as the app shows it. `record` is how the Pod has it. */
function fromPod(id, record) {
  const values = (list) => list.map((item) => item.value)
  return {
    id, record, fn: record.name, emails: values(record.emails), tels: values(record.phoneNumbers),
    webid: record.webIds[0]?.value || '', note: record.note || ''
  }
}

/** Keeps the items that stay, because the Pod knows more about them, such as "work". */
function items(values, old) {
  const kept = (value, i) => old.find((item) => item.value === value) ||
    // In a list of the same length, a new value is a correction of the one it replaces.
    (values.length === old.length && !values.includes(old[i].value) ? old[i] : {})
  return values.map((value, i) => ({ ...kept(value, i), value }))
}

/** Only what changed, so that other apps' changes to the rest are kept. */
export function toPod(data, before = fromPod('', { name: '', emails: [], phoneNumbers: [], webIds: [] })) {
  const changes = {}, { emails, phoneNumbers, webIds } = before.record
  const [first, ...others] = webIds
  // Address books show contacts by name, so there each contact has one.
  const name = data.fn || data.emails[0] || data.tels[0] || data.webid
  if (name !== before.fn) changes.name = name
  if (!same(data.emails, before.emails)) changes.emails = items(data.emails, emails)
  if (!same(data.tels, before.tels)) changes.phoneNumbers = items(data.tels, phoneNumbers)
  if (data.webid !== before.webid) changes.webIds = data.webid ? [{ ...first, value: data.webid }, ...others] : others
  if (data.note !== before.note) changes.note = data.note
  return changes
}

/** `own` is the module of storage.js. */
export function contactBook(own) {
  let pod, inPod = [], reading = Promise.resolve()
  async function read(source) {
    const found = Object.entries(await source.getAll()).map(([id, record]) => fromPod(id, record))
    // Another storage may be connected by now.
    if (pod === source) inPod = found
  }
  return {
    /** Starts with the address books of a Pod, or without. */
    open(source) {
      pod = source
      inPod = []
      const done = source ? read(source) : Promise.resolve()
      reading = done.catch(() => {})
      return done
    },
    async list() {
      return [...await own.list(), ...inPod].sort((a, b) => (a.fn || '').localeCompare(b.fn || ''))
    },
    async save(input, existing) {
      const data = { fn: '', emails: [], tels: [], webid: '', note: '', ...input }
      await reading
      if (existing ? !existing.record : !pod) return own.save({ ...data, id: existing?.id })
      if (!pod) throw new Error('Connect your Pod again to change this contact.')
      const source = pod
      try {
        const id = existing ? existing.id : await source.create(toPod(data))
        const record = existing ? await source.update(id, toPod(data, existing)) : await source.get(id)
        if (pod === source) inPod = [...inPod.filter((c) => c.id !== id), fromPod(id, record)]
      } catch (error) {
        // Part of the change may be there.
        await read(source).catch(() => {})
        throw error
      }
    },
    async remove(contact) {
      if (!contact.record) return own.remove(contact.id)
      await reading
      if (!pod) throw new Error('Connect your Pod again to remove this contact.')
      const source = pod
      try {
        await source.delete(contact.id)
        if (pod === source) inPod = inPod.filter((c) => c.id !== contact.id)
      } catch (error) {
        await read(source).catch(() => {})
        throw error
      }
    }
  }
}
