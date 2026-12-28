# Notes on Contacts

What is specific to this app. The rules that all our forks share are in
[AGENTS.md](AGENTS.md).

- **Upstream:** [solid-apps/contacts](https://github.com/solid-apps/contacts)
- **Default branch:** `gh-pages`, as upstream. This fork has no live site.

## Code

- `index.html`, `app.js` and `style.css` are the original app, for a Solid pod.
- `atomic/contacts-<version>.js` is the version for an Atomic drive: one module
  that exports `view()`, with no build step.

The Atomic version keeps each contact as a row. It uses the columns `email`,
`phone`, `webid` and `notes` when the table has all of them. Until then it keeps
those fields as JSON in the description, and moves them once the columns exist.
Keep these names. `email` is also in Atomic's shared contact vocabulary,
`https://atomicdata.dev/contact/v1`; the other three are not in it yet.

## Checks

Use Node.js 22. There is nothing to install.

- `npm test`
