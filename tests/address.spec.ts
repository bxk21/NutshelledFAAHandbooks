// What the address says: the search over a page, and the section being read.
import { expect, test, type Page } from '@playwright/test';

const CHAPTER = '/phak/05-aerodynamics-of-flight';
const box = (page: Page) => page.getByRole('searchbox');
const results = (page: Page) => page.locator('#search-results');
const hits = (page: Page) => page.locator('.result-hit');
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true }).first();
const steps = (page: Page) => page.evaluate(() => history.length);
/** Marks the loaded page: the mark is gone if anything loads it again. */
const mark = (page: Page) => page.evaluate(() => { document.documentElement.dataset.loaded = 'once'; });
const expectNotReloaded = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-loaded', 'once');

test.describe('a search', () => {
  test('has an address, and Back returns to the page where it was without loading it', async ({ page }) => {
    await page.goto(CHAPTER);
    await heading(page, 'Ground Effect').evaluate((el) => el.scrollIntoView());
    await expect(page).toHaveURL(`${CHAPTER}#ground-effect`);
    const before = await page.evaluate(() => scrollY);
    await mark(page);
    await box(page).fill('stall');
    await expect(page).toHaveURL(`${CHAPTER}?search=stall#ground-effect`);
    await expect(page).toHaveTitle(/“stall”/);
    await page.goBack();
    await expect(page).toHaveURL(`${CHAPTER}#ground-effect`);
    await expect(results(page)).toBeHidden();
    await expect(box(page)).toHaveValue('');
    await expect(page).toHaveTitle(/^Chapter 5/);
    expect(await page.evaluate(() => scrollY)).toBe(before);
    await page.goForward();
    await expect(box(page)).toHaveValue('stall');
    await expect(hits(page).first()).toBeVisible();
    await expectNotReloaded(page);
  });

  test('is one step in the history however much is typed', async ({ page }) => {
    await page.goto(CHAPTER);
    const before = await steps(page);
    for (const term of ['lift', 'lift and', 'lift and drag']) {
      await box(page).fill(term);
      await expect.poll(() => new URL(page.url()).searchParams.get('search')).toBe(term);
    }
    expect(await steps(page)).toBe(before + 1);
    await page.goBack();
    await expect(page).toHaveURL(CHAPTER);
  });

  test('opens from its address, with its handbook, and closes onto the page', async ({ page }) => {
    await page.goto(`${CHAPTER}?search=ground+effect&handbook=PHAK`);
    await expect(box(page)).toHaveValue('ground effect');
    await expect(page.getByRole('button', { name: 'PHAK' })).toHaveAttribute('aria-pressed', 'true');
    await expect(hits(page).first()).toBeVisible();
    await page.getByRole('button', { name: 'Back to the page' }).click();
    await expect(results(page)).toBeHidden();
    await expect(page).toHaveURL(CHAPTER);
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  });

  for (const [how, clear] of [
    ['Escape', (page: Page) => box(page).press('Escape')],
    ['emptying the box', (page: Page) => box(page).fill('')],
    ['"Back to the page"', (page: Page) => page.getByRole('button', { name: 'Back to the page' }).click()],
  ] as const) {
    test(`${how} leaves no second copy of the page in the history`, async ({ page }) => {
      await page.goto('/');
      await page.goto(CHAPTER);
      await box(page).fill('stall');
      await expect(page).toHaveURL(/search=stall/);
      await clear(page);
      await expect(page).toHaveURL(CHAPTER);
      await expect(results(page)).toBeHidden();
      await page.goBack();
      await expect(page).toHaveURL('/');
    });
  }

  test('typed the moment the last one is cleared is kept', async ({ page }) => {
    await page.goto(CHAPTER);
    await box(page).fill('stall');
    await expect(page).toHaveURL(/search=stall/);
    await box(page).evaluate((el: HTMLInputElement) => {
      for (const value of ['', 'spin']) {
        el.value = value;
        el.dispatchEvent(new InputEvent('input', { bubbles: true }));
      }
    });
    await expect(page).toHaveURL(`${CHAPTER}?search=spin`);
    await expect(box(page)).toHaveValue('spin');
    await expect(results(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(CHAPTER);
    await expect(results(page)).toBeHidden();
  });

  test('a result on the same page opens without loading, and Back lists the results again', async ({ page }) => {
    await page.goto(CHAPTER);
    await mark(page);
    await box(page).fill('axes of an aircraft');
    const open = page.locator(`.open-in-chapter[href="${CHAPTER}#axes-of-an-aircraft"]`);
    await open.click();
    await expect(page).toHaveURL(`${CHAPTER}#axes-of-an-aircraft`);
    await expect(results(page)).toBeHidden();
    await expect(heading(page, 'Axes of an Aircraft')).toBeInViewport();
    await page.goBack();
    await expect(page).toHaveURL(/search=axes\+of\+an\+aircraft/);
    await expect(open).toBeVisible();
    await expectNotReloaded(page);
  });

  test('Back from a result on another page lists as many results, scrolled to the same one', async ({ page }) => {
    await page.goto('/');
    await box(page).fill('altitude');
    await expect(hits(page).first()).toBeVisible();
    const before = await hits(page).count();
    await page.getByRole('button', { name: 'Show more' }).click();
    await expect.poll(() => hits(page).count()).toBeGreaterThan(before);
    const count = await hits(page).count();
    const last = hits(page).last().locator('.open-in-chapter');
    await last.click();
    await expect(page).not.toHaveURL(/search=/);
    await page.goBack();
    await expect(hits(page)).toHaveCount(count);
    await expect(last).toBeInViewport();
  });

  test('in the address does not make Nutshell download the page it is on', async ({ page }) => {
    await page.goto(`${CHAPTER}?search=axes+of+an+aircraft`);
    let fetches = 0;
    page.on('request', (r) => { if (new URL(r.url()).pathname === CHAPTER) fetches++; });
    const hit = page.locator(`.result-hit[data-key="${CHAPTER}#axes-of-an-aircraft"]`);
    await hit.locator('a.nutshell-expandable').first().click();
    await expect(hit.locator('.nutshell-bubble')).toContainText(/axis|axes/i);
    await box(page).press('Escape');
    await page.locator('#content a.nutshell-expandable', { hasText: /Figure 5-\d/ }).first().click();
    await expect(page.locator('#content .nutshell-bubble img').first()).toBeAttached();
    expect(fetches).toBe(0);
  });
});

test.describe('a section', () => {
  test('is in the address while it is at the top of the screen, and not in the history', async ({ page }) => {
    await page.goto(CHAPTER);
    const before = await steps(page);
    // Its heading is on the screen, but another section is still at the top.
    await heading(page, 'Ground Effect').evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight / 2));
    await expect(page).toHaveURL(/#/);
    await expect(page).not.toHaveURL(/#ground-effect$/);
    await heading(page, 'Ground Effect').evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY + 60));
    await expect(page).toHaveURL(`${CHAPTER}#ground-effect`);
    await page.evaluate(() => scrollTo(0, 0));
    await expect(page).toHaveURL(CHAPTER);
    expect(await steps(page)).toBe(before);
  });

  test('has a heading that links to it, and a click copies the link', async ({ page, context, baseURL }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(CHAPTER);
    await heading(page, 'Ground Effect').getByRole('link').click();
    await expect(page).toHaveURL(`${CHAPTER}#ground-effect`);
    await expect(page.getByText('Link to this section copied.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}${CHAPTER}#ground-effect`);
  });

  test('too near the end to reach the top keeps its link', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 2000 });
    await page.goto(CHAPTER);
    const id = await page.locator('article > :is(h2, h3, h4)').last().getAttribute('id');
    await page.goto('/');
    await page.goto(`${CHAPTER}#${id}`);
    await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
    await page.waitForTimeout(700); // longer than the scroll handler waits
    await expect(page).toHaveURL(`${CHAPTER}#${id}`);
  });
});

test('looking something up through a link does not lose the place kept, but reading on does move it', async ({ page }) => {
  const places = () => page.evaluate(() => localStorage.getItem('places') ?? '');
  await page.goto(CHAPTER);
  await heading(page, 'Ground Effect').evaluate((el) => el.scrollIntoView());
  await expect.poll(places).toContain('Ground Effect');
  await page.goto('/');
  await page.goto(`${CHAPTER}#AxesofanAircraft`);
  await expect(heading(page, 'Axes of an Aircraft')).toBeInViewport();
  await page.goto('/');
  expect(await places()).toContain('Ground Effect');
  await page.goto(`${CHAPTER}#AxesofanAircraft`);
  await page.evaluate(() => scrollBy(0, innerHeight * 1.5));
  await expect.poll(places).not.toContain('Ground Effect');
});
