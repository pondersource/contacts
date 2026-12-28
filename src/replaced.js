// When something was changed here and on another device before the two synced,
// rs.js keeps the version of the storage and emits a `conflict` event. This
// remembers the version that was made here, so that the person can take it back.
// It is kept in this browser, also after a reload.

/**
 * `client` is the one of the data module, `type` and `folder` are of its
 * documents. `fields(document)` gives what the page shows, as {label: text}.
 */
export function replacedEdits(client, { type, folder, fields, disk = globalThis.localStorage }) {
  const key = 'replaced:' + client.base + folder
  const read = () => JSON.parse(disk.getItem(key) || '{}')
  function write(edits) {
    if (Object.keys(edits).length) disk.setItem(key, JSON.stringify(edits))
    else disk.removeItem(key)
  }
  function forget(path) {
    const { [path]: _, ...others } = read()
    write(others)
  }
  function different(mine, now) {
    const before = mine ? fields(mine) : {}, after = now ? fields(now) : {}
    return Object.keys({ ...before, ...after }).filter((label) => (before[label] || '') !== (after[label] || ''))
      .map((label) => ({ label, mine: before[label] || '', now: after[label] || '' }))
  }

  client.on('change', ({ origin, relativePath, oldValue, newValue }) => {
    if (origin !== 'conflict' || !relativePath.startsWith(folder)) return
    // A second conflict on the same document takes the place of the first: it has the latest edit made here.
    write({ ...read(), [relativePath]: { mine: oldValue || null, now: newValue || null } })
  })

  return {
    /** [{path, mine, now, changes: [{label, mine, now}]}], where a version that was deleted is null. */
    list() {
      return Object.entries(read()).map(([path, { mine, now }]) => ({ path, mine, now, changes: different(mine, now) }))
        .filter(({ changes }) => changes.length)
    },
    /** Saves the version that was made here again. */
    async restore(path) {
      const { mine } = read()[path]
      if (mine) await client.storeObject(type, path, mine)
      else await client.remove(path)
      forget(path)
    },
    forget,
    clear: () => disk.removeItem(key)
  }
}

/** One notice for each edit that was replaced. `restore` and `forget` get its path. */
export function replacedNotices(edits, { nameOf, restore, forget }) {
  return edits.map(({ path, mine, now, changes }) => {
    const element = (tag, props, ...children) => {
      const made = Object.assign(document.createElement(tag), props)
      made.append(...children)
      return made
    }
    const button = (text, className, action) => element('button', {
      className,
      textContent: text,
      onclick: ({ currentTarget }) => {
        for (const one of currentTarget.parentElement.children) one.disabled = true
        action(path)
      }
    })
    const name = `“${nameOf(now || mine)}”`
    const what = !now ? `${name} was removed on another device. You had changed it here.`
      : !mine ? `${name} is back. You removed it here, but it was changed on another device.`
        : `${name} was changed on another device too. That version replaced yours.`
    return element('div', { className: 'card replaced' },
      element('p', { textContent: what }),
      ...(mine && now ? [element('ul', {}, ...changes.map((change) =>
        element('li', { textContent: `${change.label}: ${change.now || 'empty'}. Yours: ${change.mine || 'empty'}` })))] : []),
      element('div', { className: 'form-actions' },
        button(mine ? 'Use my version' : 'Remove it again', 'ghost', restore),
        button(now ? 'Keep it as it is' : 'Leave it removed', 'ghost', forget)))
  })
}
