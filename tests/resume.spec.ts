import { expect, test, type Page } from '@playwright/test';

const CHAPTER = '/phak/05-aerodynamics-of-flight';
const heading = (page: Page) => page.getByRole('heading', { name: 'Ground Effect', exact: true }).first();
const places = (page: Page) => page.evaluate(() => localStorage.getItem('places') ?? '');
const note = (page: Page) => page.getByText('This is where you stopped reading.');

/** Scrolls to a section and waits until the place is kept. */
async function readTo(page: Page) {
  await page.goto(CHAPTER);
  await heading(page).evaluate((el) => el.scrollIntoView());
  await expect.poll(() => places(page)).toContain('Ground Effect');
}

test('a chapter opens where the reader stopped, and offers the top', async ({ page }) => {
  await readTo(page);
  await page.goto('/');
  await page.goto(CHAPTER);
  await expect(heading(page)).toBeInViewport();
  await page.getByRole('button', { name: 'Start from the top' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  await expect(note(page)).toBeHidden();
});

test('the place is the same paragraph on a screen of another width', async ({ page }) => {
  await readTo(page);
  await page.goto('/');
  await page.setViewportSize({ width: 600, height: 700 });
  await page.goto(CHAPTER);
  await expect(heading(page)).toBeInViewport();
});

test('a place at the very end is kept on a screen shorter than the footer', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 200 });
  await page.goto(CHAPTER);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => places(page)).toContain('"part":1');
  await page.goto('/');
  await page.goto(CHAPTER);
  await expect(note(page)).toBeVisible();
  expect(await page.evaluate(() => scrollY > document.documentElement.scrollHeight - 800)).toBe(true);
});

test('a link to a section goes there, not to the saved place', async ({ page }) => {
  await readTo(page);
  await page.goto('/');
  await page.goto(`${CHAPTER}#AxesofanAircraft`);
  await expect(page.getByRole('heading', { name: 'Axes of an Aircraft', exact: true })).toBeInViewport();
  await expect(note(page)).toBeHidden();
});

test('the home page lists the last places read, also after Back', async ({ page }) => {
  await page.goto('/');
  const list = page.getByRole('navigation', { name: 'Continue reading' });
  await expect(list).toBeHidden();
  await page.locator(`main a[href="${CHAPTER}"]`).click();
  await heading(page).evaluate((el) => el.scrollIntoView());
  await expect.poll(() => places(page)).toContain('Ground Effect');
  await page.goBack();
  await expect(list).toContainText('PHAK Chapter 5: Aerodynamics of Flight, at “Ground Effect”');
  await list.getByRole('link').click();
  await expect(heading(page)).toBeInViewport();
});

test('turning it off forgets every place and keeps no new one', async ({ page }) => {
  await readTo(page);
  await page.getByRole('button', { name: 'Options' }).click();
  await page.getByRole('checkbox', { name: 'Remember where I was' }).uncheck();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.goto('/');
  await expect(page.locator('#continue')).toBeHidden();
  await page.goto(CHAPTER);
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  expect(await places(page)).toBe('');
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(page.getByRole('checkbox', { name: 'Remember where I was' })).not.toBeChecked();
});
