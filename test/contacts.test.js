import assert from 'node:assert/strict';
import test from 'node:test';
import {appTable, parseVcf} from '../atomic/contacts-0.1.0.js';
import {fakeStore} from './fake-store.js';

const names = ['email', 'phone', 'webid', 'notes'];
const prefix = 'contacts-contact/v1:';
const ada = {name: 'Ada', email: 'ada@example.org', phone: '+44 20'};

test('reads the people in a vCard file', () => {
  const text = [
    'BEGIN:VCARD', 'FN:Ada Lovelace', 'item1.EMAIL;type=INTERNET:ada@example.org',
    'EMAIL:ada@work.example', 'TEL;TYPE=CELL:+44 20', 'NOTE:first line\\nsecond\\, long', '  line', 'END:VCARD',
    'BEGIN:VCARD', 'N:Hopper;Grace;Brewster;;', 'END:VCARD',
    'BEGIN:VCARD', 'END:VCARD'
  ].join('\r\n');
  assert.deepEqual(parseVcf(text), [
    {name: 'Ada Lovelace', email: 'ada@example.org, ada@work.example', phone: '+44 20', notes: 'first line\nsecond, long line'},
    {name: 'Grace Brewster Hopper', email: '', phone: '', notes: ''}
  ]);
});

test('keeps a contact without columns, and changes and removes it', async () => {
  const table = await appTable(fakeStore(), prefix, names);
  await table.save(ada);
  let [row] = await table.list();
  assert.equal(row.email, 'ada@example.org');
  await table.save({...row, email: '', phone: '1'});
  [row] = await table.list();
  assert.deepEqual([row.email, row.phone], [undefined, '1']);
  await table.remove(row.subject);
  assert.deepEqual(await table.list(), []);
});

test('moves a contact into columns once they exist', async () => {
  const store = fakeStore();
  await (await appTable(store, prefix, names)).save(ada);
  store.getColumns = async () => Object.fromEntries(names.map(name => [name, 'https://example.org/' + name]));
  const table = await appTable(store, prefix, names);
  await table.moveToColumns();
  const [row] = store.rows.values();
  assert.equal(row.get('https://example.org/email'), 'ada@example.org');
  assert.equal(row.get('https://atomicdata.dev/properties/description'), undefined);
  assert.equal((await table.list())[0].phone, '+44 20');
});

test('shows a row it cannot read as broken', async () => {
  const store = fakeStore();
  await store.newResource({parent: 'table', isA: ['class'], propVals: {'https://atomicdata.dev/properties/description': prefix + '{'}});
  assert.equal((await (await appTable(store, prefix, names)).list())[0].broken, true);
});
