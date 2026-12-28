# Notes on Contacts

What is specific to this app. The rules that all our forks share are in
[AGENTS.md](AGENTS.md).

- **Upstream:** [solid-apps/contacts](https://github.com/solid-apps/contacts)
- **Live site:** <https://contacts.pondersource.com>, published on every push to
  `gh-pages`, the default branch (`.github/workflows/pages.yml`). The Pages
  source of the repository has to be "GitHub Actions".

## Code

| File | |
| --- | --- |
| `app.js`, `index.html`, `style.css` | The page, close to upstream, and the connection. |
| `src/storage.js` | The remoteStorage.js data module, `/contacts/items/<id>`. |
| `src/book.js` | One list out of that module and the address books of a Solid Pod. A contact is saved where it came from. |
| `src/replaced.js` | Remembers an edit that rs.js replaced with one from another device (a `conflict` event), and the notice that offers it back. Calendar has the same file. |
| `src/vcard.js`, `src/link.js` | Reading .vcf files, and which WebIDs become a link. |
| `atomic/contacts-<version>.js` | The version for an Atomic drive: one module that exports `view()`, with no build step. |

We do not use the `Contacts` module of data-modules for other storages than
Solid. It keeps one address book with fixed addresses there. When two browsers
both had contacts before they connected to the same storage, syncing stopped with
"A pending local change needs review" and no contact could be read.

`vendor/contacts-native.js` is `contacts/native` of
[pondersource/data-modules](https://github.com/pondersource/data-modules), branch
`claude/contacts-webid`, commit 1b6ff89, on top of pull request 33. To make it
again, run this in `remotestorage/` there, after `npm ci`:

```sh
npx esbuild --bundle --format=esm --target=es2022 --minify-syntax --minify-whitespace \
  --legal-comments=inline --outfile=contacts-native.js <<'EOF'
import {Parser, Writer, DataFactory} from 'n3';
import {createNativeContacts} from '../contacts/native/src/index.js';
export const nativeContacts = createNativeContacts({Parser, Writer, DataFactory});
EOF
```

The Atomic version keeps each contact as a row. It uses the columns `email`,
`phone`, `webid` and `notes` when the table has all of them. Until then it keeps
those fields as JSON in the description, and moves them once the columns exist.
Keep these names. `email` is also in Atomic's shared contact vocabulary,
`https://atomicdata.dev/contact/v1`; the other three are not in it yet.

## Checks

Use Node.js 22 and `npm ci`.

- `npm test`
- `npm run build`
- `npm --prefix acceptance test` for the browser tests, after
  `npm ci --prefix acceptance` and
  `npx --prefix acceptance playwright install chromium`. Most of them replace
  rs.js with [acceptance/rs-stub](acceptance/rs-stub/README.md);
  `remotestorage.spec.cjs` uses the real one with a local storage server.
