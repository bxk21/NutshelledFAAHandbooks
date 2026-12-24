import { expect, test } from '@playwright/test';

// The Aviation Weather Handbook: numbered sections, real tables, coded reports, no glossary of its own.
const OBSERVATIONS = '/awh/24-observations';

test('a table named in the text opens in place, with its rows', async ({ page }) => {
  await page.goto(OBSERVATIONS);
  await page.locator('#content a.nutshell-expandable', { hasText: /Table 24-3/ }).first().click();
  const bubble = page.locator('#content .nutshell-bubble').first();
  await expect(bubble).toContainText('Table 24-3.');
  await expect(bubble.locator('table')).toContainText('Volcanic Ash');
});

test('a numbered section named in the text opens in place', async ({ page }) => {
  await page.goto('/awh/27-forecasts');
  const link = page.locator('#content a.nutshell-expandable', { hasText: /^:?Section \d+\.\d/ }).first();
  await link.click();
  await expect(page.locator('#content .nutshell-bubble').first()).toContainText(/\w{4}/);
});

test('"Appendix G" opens the list of websites in place', async ({ page }) => {
  await page.goto(OBSERVATIONS);
  await page.locator('#content a.nutshell-expandable', { hasText: /^:?Appendix G$/ }).first().click();
  const bubble = page.locator('#content .nutshell-bubble').first();
  await expect(bubble.locator('a[href="https://www.faa.gov/pilots/safety/notams_tfr"]')).toBeVisible();
});

test('its words open the glossary of the Pilot’s Handbook', async ({ page }) => {
  await page.goto('/awh/07-earth-atmosphere-heat-imbalances');
  await expect(page.locator('header a', { hasText: 'Glossary' })).toHaveAttribute('href', '/phak/glossary');
  await page.goto('/awh/06-water-vapor');
  await page.locator('#content a.nutshell-expandable[href^="/phak/glossary#"]').first().click();
  await expect(page.locator('#content .nutshell-bubble').first()).toContainText(/\w{4}/);
});

test('a figure from someone else shows whose it is', async ({ page }) => {
  await page.goto('/awh/16-mountain-weather');
  await expect(page.locator('figure', { hasText: 'Bedard, 1993' }).first()).toBeVisible();
});

for (const path of ['03-overview-of-aviation-weather-information', '24-observations', '26-advisories', '27-forecasts', 'appendix-d-stop-for-operations-in-a-noncontiguous-state', 'appendix-e-abbreviations-acronyms-and-initialisms', 'appendix-f-units-of-measurement', 'appendix-g-websites']) {
  test(`the tables and coded reports of ${path} stay inside the page`, async ({ page }) => {
    await page.goto(`/awh/${path}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const spill = await page.locator('#content table, #content pre').evaluateAll((all) => all
      .filter((el) => el.closest('.table-scroll, pre')!.getBoundingClientRect().right > document.documentElement.clientWidth + 1).length);
    expect(spill).toBe(0);
  });
}

test('a numbered section is found by its name', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'AWH' }).click();
  await page.getByRole('searchbox').fill('clear icing');
  await expect(page.locator('.result-hit').first()).toContainText('20.3.2 Clear Icing');
});
