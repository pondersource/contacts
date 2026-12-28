/** Just enough of an Atomic app's `store` for the functions that keep data. */
export function fakeStore({columns = {}} = {}) {
  const core = 'https://atomicdata.dev/properties/';
  const rows = new Map();
  let next = 0;
  const resource = (subject, values) => ({
    subject,
    get: property => values[property],
    set(property, value) { values[property] = value; },
    remove(property) { delete values[property]; },
    async save() {},
    async destroy() { rows.delete(subject); }
  });
  return {
    rows,
    getData: async () => ({table: 'table', rowClass: 'class'}),
    getColumns: async () => columns,
    getRows: async () => [...rows.values()],
    getResource: async subject => rows.get(subject) ?? {error: new Error('not found')},
    async newResource({parent, isA, propVals}) {
      const subject = 'row' + next++;
      rows.set(subject, resource(subject, {[core + 'parent']: parent, [core + 'isA']: isA, ...propVals}));
      return rows.get(subject);
    },
    subscribe() {}
  };
}
