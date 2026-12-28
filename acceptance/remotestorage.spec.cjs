// The test with the real rs.js and a real storage server.
const { test, expect } = require('@playwright/test');
const { connect, signUp } = require('./rs-stub/real.cjs');

test('a contact made before connecting is there on a fresh browser', async ({ page, browser, baseURL, request, contextOptions }) => {
  const account = await signUp(request, 'http://localhost:8332');
  await page.goto('/');
  await page.getByRole('button', { name: '+ Add', exact: true }).click();
  await page.getByPlaceholder('Name').fill('Ada Lovelace');
  await page.getByPlaceholder('Emails').fill('ada@example.org');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('1 contact in this browser.');
  await page.locator('.rs-box-initial').click();
  await connect(page, account);
  await expect(page.getByRole('status')).toHaveText('1 contact in your storage.');

  const context = await browser.newContext({ ...contextOptions, baseURL });
  const fresh = await context.newPage();
  await fresh.goto('/');
  await fresh.locator('.rs-box-initial').click();
  await connect(fresh, account);
  // This waits until the first browser has saved it and this one has synced.
  await expect(fresh.getByRole('link', { name: 'ada@example.org' })).toBeVisible({ timeout: 40_000 });

  await fresh.locator('.rs-widget').click();
  await fresh.getByRole('button', { name: 'Disconnect' }).click();
  await expect(fresh.getByRole('status')).toHaveText('0 contacts in this browser.');
  await context.close();
});
