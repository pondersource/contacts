// The app with a stand-in for rs.js, so the test itself holds the storage.
const { test: base, expect } = require('@playwright/test');
const { fixtures } = require('./rs-stub/playwright.cjs');

const test = base.extend(fixtures);

const button = (page, name) => page.getByRole('button', { name, exact: true });
const summary = page => page.getByRole('status');
const cards = page => page.locator('.contact');
const card = (page, name) => cards(page).filter({ hasText: name });
const saved = storage => storage.paths().map(path => storage.json(path));
const names = storage => saved(storage).map(contact => contact.fn).sort();

async function add(page, name) {
  await button(page, '+ Add').click();
  await page.getByPlaceholder('Name').fill(name);
  await button(page, 'Save').click();
  await expect(card(page, name)).toBeVisible();
}

/** Someone as this app saves them, for a test that starts with a contact in the storage. */
const ada = { fn: 'Ada Lovelace', emails: ['ada@example.org'], tels: ['+44 20'], webid: '', note: '' };
const adaPath = '/contacts/items/ada';

test('a contact is saved, changed and removed', async ({ page, storage }) => {
  await page.goto('/');
  await expect(summary(page)).toHaveText('0 contacts in your storage.');
  await button(page, '+ Add').click();
  await button(page, 'Save').click();
  await expect(page.getByText('Add a name, email, phone or WebID')).toBeVisible();
  await page.getByPlaceholder('Name').fill('Ada Lovelace');
  await page.getByPlaceholder('Emails').fill('ada@example.org, ada@work.example');
  await page.getByPlaceholder('Phones').fill('+44 20');
  await page.getByPlaceholder('WebID').fill('https://ada.example/card#me');
  await page.getByPlaceholder('Note').fill('Likes numbers');
  await button(page, 'Save').click();

  await expect(page.getByRole('link', { name: 'ada@work.example' })).toHaveAttribute('href', 'mailto:ada@work.example');
  await expect(summary(page)).toHaveText('1 contact in your storage.');
  const values = {
    fn: 'Ada Lovelace', emails: ['ada@example.org', 'ada@work.example'], tels: ['+44 20'],
    webid: 'https://ada.example/card#me', note: 'Likes numbers',
  };
  await expect.poll(() => saved(storage)).toEqual([expect.objectContaining(values)]);
  const [path] = storage.paths();
  expect(path).toMatch(/^\/contacts\/items\/[\w-]+$/);

  await button(page, 'Edit').click();
  await page.getByPlaceholder('Emails').fill('ada@example.org');
  await button(page, 'Save').click();
  await expect(page.getByRole('link', { name: 'ada@work.example' })).toHaveCount(0);
  await expect.poll(() => storage.json(path)).toMatchObject({ ...values, emails: ['ada@example.org'] });
  expect(storage.paths()).toEqual([path]);

  page.once('dialog', dialog => dialog.dismiss());
  await button(page, 'Remove').click();
  await expect(cards(page)).toHaveCount(1);
  page.once('dialog', dialog => dialog.accept());
  await button(page, 'Remove').click();
  await expect(cards(page)).toHaveCount(0);
  await expect.poll(() => storage.paths()).toEqual([]);
});

test('two devices show the same contacts', async ({ page, newDevice }) => {
  await page.goto('/');
  await add(page, 'Grace Hopper');
  const other = await newDevice();
  await other.goto('/');
  await card(other, 'Grace Hopper').getByRole('button', { name: 'Edit' }).click();
  await other.getByPlaceholder('Phones').fill('+1 555');
  await button(other, 'Save').click();
  await expect(card(page, 'Grace Hopper')).toContainText('+1 555');

  page.once('dialog', dialog => dialog.accept());
  await button(page, 'Remove').click();
  await expect(summary(other)).toHaveText('0 contacts in your storage.');
});

test('a change from another app appears, but does not disturb an edit', async ({ page, storage }) => {
  await storage.write(adaPath, ada);
  await page.goto('/');
  await storage.write(adaPath, { ...ada, note: 'Written elsewhere' });
  await expect(card(page, 'Ada')).toContainText('Written elsewhere');

  await button(page, 'Edit').click();
  await page.getByPlaceholder('Name').fill('Ada King');
  await storage.write('/contacts/items/grace', { ...ada, fn: 'Grace Hopper' });
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some(key => key.endsWith('/grace')))).toBe(true);
  await expect(page.getByPlaceholder('Name')).toHaveValue('Ada King');
  await button(page, 'Save').click();
  await expect(cards(page)).toHaveCount(2);
  await expect(card(page, 'Ada King')).toBeVisible();
  await expect.poll(() => names(storage)).toEqual(['Ada King', 'Grace Hopper']);
});

test('an edit that another device replaced is shown and can be taken back', async ({ page, storage }) => {
  await storage.write(adaPath, ada);
  await page.goto('/');
  await expect(card(page, 'Ada')).toBeVisible();
  storage.offline = true;
  await button(page, 'Edit').click();
  await page.getByPlaceholder('Phones').fill('+44 99');
  await button(page, 'Save').click();
  await expect(card(page, 'Ada')).toContainText('+44 99');
  await storage.write(adaPath, { ...ada, note: 'Written elsewhere' });
  storage.offline = false;
  await storage.notify();

  const notice = page.getByRole('alert');
  await expect(notice).toContainText('“Ada Lovelace” was changed on another device too. That version replaced yours.');
  await expect(notice.getByRole('listitem')).toHaveText(['Phones: +44 20. Yours: +44 99', 'Note: Written elsewhere. Yours: empty']);
  await expect(card(page, 'Ada')).toContainText('+44 20');
  // It is not lost when the page closes.
  await page.reload();
  await button(page, 'Use my version').click();
  await expect(notice).toBeEmpty();
  await expect(card(page, 'Ada')).toContainText('+44 99');
  await expect.poll(() => storage.json(adaPath)).toMatchObject({ tels: ['+44 99'], note: '' });
});

test('people from a .vcf file are saved, and can be searched', async ({ page, storage }) => {
  await page.goto('/');
  const text = [
    'BEGIN:VCARD', 'FN:Ada Lovelace', 'EMAIL:ada@example.org', 'NOTE:one\\, two', 'END:VCARD',
    'BEGIN:VCARD', 'N:Hopper;Grace;;;', 'TEL;TYPE=CELL:+1 555', 'END:VCARD',
  ].join('\r\n');
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Import .vcf').click();
  await (await chooser).setFiles({ name: 'people.vcf', mimeType: 'text/vcard', buffer: Buffer.from(text) });
  await expect(page.getByText('imported 2')).toBeVisible();
  await expect(cards(page)).toHaveCount(2);
  await expect.poll(() => saved(storage).sort((a, b) => a.fn.localeCompare(b.fn))).toEqual([
    expect.objectContaining({ fn: 'Ada Lovelace', emails: ['ada@example.org'], tels: [], note: 'one, two' }),
    expect.objectContaining({ fn: 'Grace Hopper', emails: [], tels: ['+1 555'] }),
  ]);

  await page.getByRole('searchbox').fill('555');
  await expect(cards(page)).toHaveText(/Grace Hopper/);
  await page.getByRole('searchbox').fill('nobody');
  await expect(page.getByText('No matches.')).toBeVisible();
});

test('changes made offline are saved when the connection is back', async ({ page, storage }) => {
  await storage.write(adaPath, ada);
  await page.goto('/');
  await expect(cards(page)).toHaveCount(1);
  storage.offline = true;
  await add(page, 'Grace Hopper');
  page.once('dialog', dialog => dialog.accept());
  await card(page, 'Ada').getByRole('button', { name: 'Remove' }).click();
  await expect(cards(page)).toHaveCount(1);
  await page.reload();
  await expect(cards(page)).toHaveText(/Grace Hopper/);
  expect(names(storage)).toEqual(['Ada Lovelace']);

  storage.offline = false;
  await storage.notify();
  await expect.poll(() => names(storage)).toEqual(['Grace Hopper']);
});

test.describe('without a connection', () => {
  test.use({ connected: false });

  test('contacts made before connecting move to the storage', async ({ page, storage }) => {
    await storage.write(adaPath, ada);
    await page.goto('/');
    await expect(summary(page)).toHaveText('0 contacts in this browser.');
    await add(page, 'Grace Hopper');
    await page.reload();
    await expect(cards(page)).toHaveText(/Grace Hopper/);
    expect(storage.paths()).toEqual([adaPath]);

    await page.locator('.rs-box-initial').click();
    await page.locator('button.rs-choose-rs').click();
    await page.locator('input[name=rs-user-address]').fill(storage.userAddress);
    await page.locator('button.rs-connect').click();
    await expect(summary(page)).toHaveText('2 contacts in your storage.');
    await expect.poll(() => names(storage)).toEqual(['Ada Lovelace', 'Grace Hopper']);
  });
});
