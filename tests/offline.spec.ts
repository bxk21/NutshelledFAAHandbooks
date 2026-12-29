import { expect, test, type Page } from '@playwright/test';

// Each test saves the whole site from the local server, so only one project runs them.
test.skip(({ isMobile }) => isMobile, 'nothing here depends on the screen');
test.describe.configure({ timeout: 120_000 });

const option = (page: Page) => page.getByRole('checkbox', { name: 'Save everything for offline use' });
const status = (page: Page) => page.locator('#offline-status');
const cached = (page: Page) => page.evaluate(async () => ((await caches.has('handbooks')) ? (await (await caches.open('handbooks')).keys()).length : 0));

async function turnOn(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(page.locator('#offline-size')).toContainText(/\d+ MB/);
  await option(page).check();
}

test('with everything saved, chapters, figures, links and search work without a connection', async ({ page, context }) => {
  await turnOn(page);
  await expect(status(page)).toContainText('Saved.', { timeout: 100_000 });
  await context.setOffline(true);

  await page.goto('/ifh/09-navigation-systems');
  const figure = page.locator('figure img').first();
  await figure.scrollIntoViewIfNeeded();
  await expect.poll(() => figure.evaluate((img) => (img instanceof HTMLImageElement ? img.naturalWidth : 0))).toBeGreaterThan(0);
  await page.locator('#content a.nutshell-expandable[href*="/glossary#"]').first().click();
  await expect(page.locator('#content .nutshell-bubble').first()).toContainText(/\w{4}/);
  await page.getByRole('searchbox').fill('density altitude');
  await expect(page.locator('.result-hit').first()).toBeVisible();

  await page.goto('/phak/04-principles-of-flight');
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(status(page)).toContainText('Saved.');

  // What is not in the copy says so, which also shows that the connection really is off.
  await page.goto('/phak/no-such-chapter');
  await expect(page.getByText('this page is not in the copy saved on this device')).toBeVisible();

  await context.setOffline(false);
  await page.goto('/');
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(option(page)).toBeChecked();
  await option(page).uncheck();
  await expect(status(page)).toHaveText('Deleted.');
  expect(await cached(page)).toBe(0);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});

test('a download cut off by a link, then by a lost connection, carries on each time', async ({ page, context }) => {
  await turnOn(page);
  await expect.poll(() => cached(page)).toBeGreaterThan(50);
  await page.goto('/phak/04-principles-of-flight');
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(page.locator('#offline-amount')).toContainText(/\d+ of \d+ MB/);
  await context.setOffline(true);
  await expect(status(page)).toContainText('Not finished.');
  expect(await cached(page)).toBeLessThan(1700);
  await context.setOffline(false);
  await expect(status(page)).toContainText('Saved.', { timeout: 100_000 });
});

test('an update downloads only what changed, and removes what is gone', async ({ page }) => {
  await turnOn(page);
  await expect(status(page)).toContainText('Saved.', { timeout: 100_000 });
  // Make the copy an old one: another version of one page, and a page the site no longer has.
  await page.evaluate(async () => {
    const cache = await caches.open('handbooks');
    const record = await (await cache.match('/offline-record'))?.json();
    Object.assign(record, { checked: 0, files: { ...record.files, '/glossary': 'old', '/phak/gone': 'old' } });
    await cache.put('/glossary', new Response('old'));
    await cache.put('/phak/gone', new Response('old'));
    await cache.put('/offline-record', Response.json(record));
  });
  const fetched: string[] = [];
  page.on('request', (r) => {
    if (r.headers()['offline-save']) fetched.push(new URL(r.url()).pathname);
  });
  await page.reload();
  await expect.poll(() => page.evaluate(async () => (await caches.match('/phak/gone')) === undefined)).toBe(true);
  // The list a second time, to see that the site did not change meanwhile.
  expect(fetched).toEqual(['/offline.json', '/glossary', '/offline.json']);
  expect(await page.evaluate(async () => (await (await caches.match('/glossary'))?.text())?.length)).toBeGreaterThan(1000);
});

test('a new version of the site that comes out during the download is saved whole', async ({ page, context }) => {
  // The first list is an old one: it has another version of a page, and lacks a figure.
  let lists = 0;
  await context.route('**/offline.json', async (route) => {
    const response = await route.fetch();
    const list: Record<string, [string, string, number][]> = await response.json();
    // Playwright refuses every request for this one address once a test intercepts any.
    list.site = list.site.filter(([path]) => path !== '/favicon.ico');
    if (++lists === 1) {
      list.figures.pop();
      list.pages[0][1] = 'old';
    }
    await route.fulfill({ response, json: list });
  });
  await page.goto('/');
  await page.getByRole('checkbox', { name: 'Save everything for offline use', includeHidden: true }).evaluate((box: HTMLInputElement) => box.click());
  await expect.poll(() => status(page).textContent(), { timeout: 100_000 }).toContain('Saved.');
  const missing = await page.evaluate(async () => {
    const list: Record<string, [string, string, number][]> = await (await fetch('/offline.json')).json();
    const files = await (await caches.match('/offline-record'))?.json().then((record) => record.files);
    return Object.values(list).flat().filter(([path, hash]) => files[path] !== hash).map(([path]) => path);
  });
  expect(missing).toEqual([]);
});
