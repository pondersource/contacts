// The remoteStorage.js data module: one private document per contact,
// /contacts/items/<id>. Each has a random name, so contacts made in different
// browsers never get in each other's way when those connect to one storage.
import { nativeContacts } from '../vendor/contacts-native.js'
import { replacedEdits } from './replaced.js'

const text = { type: 'string' }
const texts = { type: 'array', items: text }

export const contactsModule = {
  name: 'contacts',
  builder(client) {
    client.declareType('contact', {
      type: 'object',
      properties: { fn: text, emails: texts, tels: texts, webid: text, note: text },
      required: ['fn', 'emails', 'tels']
    })
    return {
      exports: {
        /** What this browser has. Changes from elsewhere arrive through `onChange`. */
        async list() {
          const items = await client.getAll('items/', false) || {}
          return Object.entries(items).filter(([, item]) => Array.isArray(item?.emails) && Array.isArray(item.tels))
            .map(([id, { fn, emails, tels, webid = '', note = '' }]) => ({ id, fn, emails, tels, webid, note }))
        },
        save: ({ id = crypto.randomUUID(), fn, emails, tels, webid = '', note = '' }) =>
          client.storeObject('contact', 'items/' + id, { fn, emails, tels, webid, note }),
        remove: (id) => client.remove('items/' + id),
        onChange: (handler) => client.on('change', handler),
        replaced: replacedEdits(client, {
          type: 'contact',
          folder: 'items/',
          fields: ({ fn, emails, tels, webid, note }) =>
            ({ Name: fn, Emails: emails?.join(', '), Phones: tels?.join(', '), WebID: webid, Note: note })
        }),
        /** The address books in a Solid Pod, which SolidOS and other apps use too. */
        pod: (connection) => nativeContacts({ backend: 'solid', ...connection },
          { permission: (mode) => client.storage.access.checkPermission('contacts', mode) })
      }
    }
  }
}
