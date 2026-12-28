# Contacts

A small address book. Your contacts are in your own storage, or in your browser
until you connect one.

This is a [Ponder Source](https://github.com/pondersource) fork of
[solid-apps/contacts](https://github.com/solid-apps/contacts), an app for Solid
pods.

- **List / search** your contacts.
- **Add / edit / remove** a contact (name, emails, phones, WebID, note).
- **Import from phone** — uses the browser's
  [Contact Picker API](https://developer.mozilla.org/en-US/docs/Web/API/Contact_Picker_API)
  where available (Chrome / Samsung Internet on Android). You pick which
  contacts to bring in; nothing is read without your tap.
- **Import .vcf** — load one or more vCard files; works in any browser.

## Where your contacts are

In your browser, until you connect a storage: remoteStorage, Nextcloud, Solid,
Dropbox, Google Drive, OneDrive, Linked Web Storage, NextGraph or Atomic. Then
they are on your other devices as well. They are always private: the app never
puts them in a public folder.

**On Solid** the app shows, changes and adds to the address books in your Pod.
Those are the ones that SolidOS uses, so other apps can use the same contacts. If
you have no private address book yet, the app makes one in `contacts/`. Fields it
does not show, such as a photo or whether a number is for work, are kept.

Contacts from before you connected your Pod stay in the app's own format. You see
and change them in the same list, but SolidOS does not show them. Changes to the
address books need a connection, and changes by another app show after a reload.

After you disconnect, this browser no longer shows the contacts. They are still
in your storage.

## Data model

Outside the address books of a Pod, each contact is a JSON document at
`/contacts/items/<random id>`:

```json
{
  "fn": "Ada Lovelace",
  "emails": ["ada@example.org"],
  "tels": ["+44 20 7946 0000"],
  "webid": "https://ada.example/profile/card#me",
  "note": ""
}
```

In a Pod a contact is vCard data in Turtle, as SolidOS writes it.

## In Atomic

`atomic/` has the version that runs as an app in an
[Atomic](https://atomic.place) drive. Each contact is a row in a table.

## Differences from upstream

- The original keeps contacts in `public/contacts/` of the Pod that serves the
  app. This fork does not read or move those.
- The "Message" button is gone. It opened another app on the same Pod server.
- Logging in goes through remoteStorage.js instead of xlogin.

## License

[AGPL-3.0-only](./LICENSE). See [REDISTRIBUTION.md](REDISTRIBUTION.md) for the
parts by others.
