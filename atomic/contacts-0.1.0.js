// Contacts for Atomic, after https://github.com/solid-apps/contacts
// SPDX-License-Identifier: AGPL-3.0-only

const core = 'https://atomicdata.dev/properties/';
const parent = core + 'parent';
const isA = core + 'isA';
const name = core + 'name';
const description = core + 'description';

/**
 * The rows of this app's table. When the table has all of `columnNames`, each
 * field is a column. Until Atomic makes those columns, the fields are kept as
 * JSON in the description; `moveToColumns` moves them once the columns exist.
 */
export async function appTable(store, prefix, columnNames) {
  const {table, rowClass} = await store.getData();
  if (!table || !rowClass) throw new Error('This app needs a table in Atomic.');
  const columns = (await store.getColumns?.(rowClass)) ?? {};
  const typed = columnNames.every(column => columns[column]);

  /** The fields kept as JSON, `undefined` for a row without them. */
  function savedAsText(row) {
    const text = row.get(description);
    if (typeof text !== 'string' || !text.startsWith(prefix)) return;
    return JSON.parse(text.slice(prefix.length));
  }

  function read(row) {
    const record = {subject: row.subject, name: row.get(name) || ''};
    let old;
    try {
      old = savedAsText(row);
    } catch {
      return {...record, broken: true};
    }
    for (const column of columnNames) {
      const value = (typed ? row.get(columns[column]) : undefined) ?? old?.[column];
      if (value !== undefined) record[column] = value;
    }
    return {...record, old: Boolean(old)};
  }

  function fill(row, record) {
    row.set(name, record.name);
    if (!typed) {
      row.set(description, asText(record));
      return;
    }
    for (const column of columnNames) {
      if (hasValue(record[column])) row.set(columns[column], record[column]);
      else if (row.get(columns[column]) !== undefined) row.remove(columns[column]);
    }
    if (row.get(description)?.startsWith(prefix)) row.remove(description);
  }

  function hasValue(value) {
    return value !== undefined && value !== '' && value !== false;
  }

  function fieldsOf(record) {
    return Object.fromEntries(columnNames
      .filter(column => hasValue(record[column]))
      .map(column => [column, record[column]]));
  }

  function asText(record) {
    return prefix + JSON.stringify(fieldsOf(record));
  }

  async function own(subject) {
    const row = await store.getResource(subject);
    if (row.error || row.get(parent) !== table || !row.get(isA)?.includes(rowClass)) {
      throw new Error('This is not a row of this app.');
    }
    return row;
  }

  return {
    async list() {
      return (await store.getRows({table, rowClass})).map(read);
    },
    async moveToColumns() {
      if (!typed) return;
      for (const row of await store.getRows({table, rowClass})) {
        const record = read(row);
        if (!record.old) continue;
        fill(row, record);
        try {
          await row.save();
        } catch {
          // Someone who may only read keeps seeing the row as it is.
          return;
        }
      }
    },
    async save(record) {
      if (record.subject) {
        const row = await own(record.subject);
        fill(row, record);
        await row.save();
        return;
      }
      const fields = typed
        ? Object.fromEntries(Object.entries(fieldsOf(record))
            .map(([column, value]) => [columns[column], value]))
        : {[description]: asText(record)};
      await store.newResource({
        parent: table, isA: [rowClass], propVals: {[name]: record.name, ...fields}
      });
    },
    async remove(subject) {
      await (await own(subject)).destroy();
    },
    subscribe: draw => store.subscribe(table, draw)
  };
}

function element(tag, properties = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(properties)) {
    if (key === 'role' || key.startsWith('aria-')) node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children);
  return node;
}

async function confirmed(store, title) {
  return store.ui?.confirm ? store.ui.confirm({title, danger: true}) : window.confirm(title);
}

const columnNames = ['email', 'phone', 'webid', 'notes'];

/** Several emails or phone numbers are one text column, separated by commas. */
const split = text => (text ?? '').split(',').map(part => part.trim()).filter(Boolean);
const join = parts => [...new Set(parts.map(part => part.trim()).filter(Boolean))].join(', ');

const unescapeVcard = text => text.replace(/\\([nN,;\\])/g, (_, char) => /n/i.test(char) ? '\n' : char);

/** The people in a .vcf file. */
export function parseVcf(text) {
  // A line that starts with a space continues the one before it.
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const people = [];
  let person;
  for (const line of lines) {
    if (/^BEGIN:VCARD\s*$/i.test(line)) person = {name: '', emails: [], phones: [], notes: ''};
    else if (/^END:VCARD\s*$/i.test(line)) {
      if (person && (person.name || person.emails.length || person.phones.length)) people.push(person);
      person = undefined;
    } else if (person) {
      const colon = line.indexOf(':');
      if (colon < 0) continue;
      // Apple writes `item1.EMAIL;type=INTERNET:`.
      const key = line.slice(0, colon).split(';')[0].split('.').pop().toUpperCase();
      const value = line.slice(colon + 1).trim();
      if (key === 'FN') person.name = unescapeVcard(value);
      else if (key === 'N' && !person.name) {
        const [family, given, middle] = value.split(';').map(unescapeVcard);
        person.name = [given, middle, family].filter(Boolean).join(' ');
      } else if (key === 'EMAIL') person.emails.push(value.replace(/^mailto:/i, ''));
      else if (key === 'TEL') person.phones.push(value.replace(/^tel:/i, ''));
      else if (key === 'NOTE') person.notes = unescapeVcard(value);
    }
  }
  return people.map(({name, emails, phones, notes}) => ({
    name: name || emails[0] || phones[0], email: join(emails), phone: join(phones), notes
  }));
}

function webAddress(value) {
  if (!value) return '';
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Enter a WebID that starts with https://');
  }
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Enter a WebID that starts with https://');
  return url.href;
}

const css = `
  .contacts { padding: 1.25rem; }
  .contacts .bar { display: flex; flex-wrap: wrap; gap: .5rem; margin-block: .75rem; }
  .contacts .bar input { flex: 1 1 12rem; }
  .contacts form { display: grid; gap: .65rem; margin-block: .75rem; }
  .contacts label { display: grid; gap: .2rem; }
  .contacts input, .contacts textarea { box-sizing: border-box; width: 100%; font: inherit; }
  .contacts ul { padding: 0; margin: 0; list-style: none; }
  .contacts li { display: flex; flex-wrap: wrap; gap: .75rem; padding-block: .75rem; border-block-start: 1px solid #8884; }
  .contacts .avatar { flex: none; display: grid; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 50%; background: var(--t-color-bg-1, #8883); font-weight: 600; }
  .contacts .who { flex: 1 1 12rem; min-width: 0; overflow-wrap: anywhere; }
  .contacts .who h2 { margin: 0; font-size: 1.05rem; }
  .contacts .who p { margin: .15rem 0 0; white-space: pre-wrap; }
  .contacts .actions { display: flex; gap: .5rem; align-items: start; }
  .contacts [hidden] { display: none; }
`;

export async function view({root, store}) {
  const table = await appTable(store, 'contacts-contact/v1:', columnNames);
  let people = [];
  let editing;

  const fields = {
    name: element('input', {autocomplete: 'off'}),
    email: element('input', {autocomplete: 'off'}),
    phone: element('input', {autocomplete: 'off'}),
    webid: element('input', {autocomplete: 'off', type: 'url', placeholder: 'https://…/profile/card#me'}),
    notes: element('textarea', {rows: 2})
  };
  const labels = {
    name: 'Name', email: 'Emails (comma-separated)', phone: 'Phones (comma-separated)',
    webid: 'WebID', notes: 'Notes'
  };
  const save = element('button', {type: 'submit', className: 'atomic-button'});
  const cancel = element('button', {type: 'button', textContent: 'Cancel'});
  const form = element('form', {hidden: true, noValidate: true},
    ...Object.entries(fields).map(([key, input]) => element('label', {}, labels[key], input)),
    element('div', {className: 'bar'}, save, cancel));
  const add = element('button', {type: 'button', className: 'atomic-button', textContent: 'Add contact'});
  const file = element('input', {type: 'file', accept: '.vcf,text/vcard', multiple: true, hidden: true, 'aria-label': 'vCard files'});
  const load = element('button', {type: 'button', textContent: 'Import .vcf'});
  const search = element('input', {type: 'search', placeholder: 'Search', 'aria-label': 'Search contacts'});
  const status = element('p', {role: 'status'});
  const list = element('ul');
  const main = element('main', {className: 'contacts atomic-ui'},
    element('h1', {textContent: 'Contacts'}),
    element('div', {className: 'bar'}, add, load, file, search), form, status, list);
  root.replaceChildren(element('style', {textContent: css}), main);

  function open(person) {
    editing = person;
    for (const [key, input] of Object.entries(fields)) input.value = person[key] ?? '';
    save.textContent = person.subject ? 'Save contact' : 'Add';
    form.hidden = false;
    fields.name.focus();
  }

  function close() {
    editing = undefined;
    form.hidden = true;
  }

  function card(person) {
    const initials = person.name.split(/\s+/).map(word => [...word][0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
    const who = element('div', {className: 'who'}, element('h2', {textContent: person.name || 'No name'}));
    if (person.broken) who.append(element('p', {textContent: 'The saved details of this contact cannot be read.'}));
    for (const line of [...split(person.email), ...split(person.phone), person.webid, person.notes]) {
      if (line) who.append(element('p', {textContent: line}));
    }
    const change = element('button', {type: 'button', textContent: 'Edit', 'aria-label': 'Edit ' + person.name});
    change.onclick = () => open(person);
    const remove = element('button', {type: 'button', textContent: 'Remove', 'aria-label': 'Remove ' + person.name});
    remove.onclick = () => run(async () => {
      if (!await confirmed(store, `Remove ${person.name || 'this contact'}?`)) return;
      await table.remove(person.subject);
      if (editing?.subject === person.subject) close();
      return 'Contact removed.';
    });
    const actions = element('div', {className: 'actions'}, ...(person.broken ? [remove] : [change, remove]));
    return element('li', {}, element('div', {className: 'avatar', textContent: initials || '?', 'aria-hidden': 'true'}), who, actions);
  }

  function draw() {
    const needle = search.value.trim().toLocaleLowerCase();
    const shown = people.filter(({name, email, phone, notes}) =>
      [name, email, phone, notes].join(' ').toLocaleLowerCase().includes(needle));
    list.replaceChildren(...shown.map(card));
    if (!shown.length) {
      list.append(element('li', {textContent: people.length ? 'No matching contacts.' : 'No contacts yet. Add one, or import a .vcf file.'}));
    }
  }

  async function refresh() {
    people = (await table.list()).sort((a, b) => a.name.localeCompare(b.name));
    draw();
  }

  /**
   * Runs one change at a time. It says what came of it last, when the app
   * takes input again.
   */
  async function run(change) {
    if (main.inert) return;
    main.inert = true;
    status.textContent = '';
    let message;
    try {
      message = await change();
    } catch (error) {
      message = error.message;
    }
    try {
      await refresh();
    } catch (error) {
      message = error.message;
    }
    main.inert = false;
    status.textContent = message ?? '';
  }

  add.onclick = () => open({});
  cancel.onclick = close;
  search.oninput = draw;
  form.onsubmit = event => {
    event.preventDefault();
    run(async () => {
      const person = {
        subject: editing?.subject,
        email: join(split(fields.email.value)),
        phone: join(split(fields.phone.value)),
        webid: webAddress(fields.webid.value.trim()),
        notes: fields.notes.value.trim()
      };
      person.name = fields.name.value.trim() || split(person.email)[0] || split(person.phone)[0];
      if (!person.name) throw new Error('Enter a name, email or phone.');
      await table.save(person);
      close();
      return person.subject ? 'Contact saved.' : 'Contact added.';
    });
  };
  load.onclick = () => file.click();
  file.onchange = () => {
    const files = [...file.files];
    file.value = '';
    run(async () => {
      let count = 0;
      for (const each of files) {
        for (const person of parseVcf(await each.text())) {
          await table.save(person);
          count++;
        }
      }
      return count === 1 ? '1 contact imported.' : `${count} contacts imported.`;
    });
  };

  await run(() => table.moveToColumns());
  table.subscribe(() => { if (!main.inert) refresh().catch(() => {}); });
}
