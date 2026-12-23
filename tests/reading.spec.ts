import { expect, test } from '@playwright/test';

const CHAPTER = '/phak/05-aerodynamics-of-flight';
const search = (page: import('@playwright/test').Page, term: string) => page.getByRole('searchbox').fill(term);

for (const [term, title] of [['ground effect', /^:?Ground Effect$/i], ['load factor', /^:?Load factors?$/i], ['p-factor', /P-factor|Asymmetric/i]] as const) {
  test(`searching "${term}" lists the section named after it first`, async ({ page }) => {
    await page.goto('/');
    await search(page, term);
    await expect(page.locator('.result-hit').first().locator('p').nth(1)).toHaveText(title);
  });
}

test('"Show more" adds results below the first ones', async ({ page }) => {
  await page.goto('/');
  await search(page, 'altitude');
  const hits = page.locator('.result-hit');
  await expect(hits.first()).toBeVisible();
  const before = await hits.count();
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect.poll(() => hits.count()).toBeGreaterThan(before);
});

test('search says so when it cannot load, and works once the connection is back', async ({ page }) => {
  await page.route('**/pagefind/**', (route) => route.abort());
  await page.goto('/');
  await search(page, 'lift');
  await expect(page.getByRole('status')).toContainText('Search could not load');
  await page.unroute('**/pagefind/**');
  await search(page, 'lift and drag');
  await expect(page.locator('.result-hit').first()).toBeVisible();
  await expect(page.getByRole('status')).toContainText(/match/);
});

test('words typed before the search script has loaded are searched for', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/_astro/Search*.js', async (route) => { await held; await route.continue(); });
  await page.goto('/', { waitUntil: 'commit' });
  await search(page, 'altitude');
  release();
  await expect(page.locator('.result-hit').first()).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveValue('altitude');
});

test('an address nothing is at still offers the site', async ({ page }) => {
  const response = await page.goto('/phak/no-such-chapter');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page.getByRole('searchbox')).toBeVisible();
});

test('a section link opened in a new tab lands on its section', async ({ page }) => {
  await page.goto(`${CHAPTER}#GroundEffect`);
  await expect(page.getByRole('heading', { name: 'Ground Effect', exact: true }).first()).toBeInViewport();
});

test('an expandable tells a screen reader whether it is open', async ({ page }) => {
  await page.goto(CHAPTER);
  const term = page.locator('#content a.nutshell-expandable').first();
  await expect(term).toHaveAttribute('aria-expanded', 'false');
  await term.click();
  await expect(term).toHaveAttribute('aria-expanded', 'true');
  await term.click();
  await expect(term).toHaveAttribute('aria-expanded', 'false');
});

test('the first Tab offers to skip to the text', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keyboard');
  await page.goto(CHAPTER);
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  await expect(page.locator('.skip-link')).toBeInViewport();
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });
  test('links read as plain words, with no colon', async ({ page }) => {
    await page.goto(CHAPTER);
    const colon = page.locator('#content a.xref .colon').first();
    await expect(colon).toBeAttached();
    await expect(colon).toBeHidden();
  });
});

test('the Instrument Flying Handbook reads as one book with its divided chapters apart', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main a[href^="/ifh/06-"]')).toHaveCount(2);
  await page.goto('/ifh/01-the-national-airspace-system');
  const acronym = page.locator('#content a.nutshell-expandable[href^="/ifh/glossary#"]').first();
  await acronym.click();
  await expect(page.locator('#content .nutshell-bubble').first()).toContainText(/\w{4}/);
});
