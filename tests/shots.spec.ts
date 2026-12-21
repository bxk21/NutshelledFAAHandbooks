// Screenshots for checking a chapter's layout by eye, in both themes, on phone and
// desktop: `npm run screenshots`. Excluded from `npm run test:e2e` by its @screens tag.
import { test } from '@playwright/test';

const CHAPTER = '/phak/04-principles-of-flight';

test('screens @screens', async ({ page }, info) => {
  const out = (name: string) => info.outputPath(`${info.project.name}-${name}.png`);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(CHAPTER);
    const term = page.locator('#content a.nutshell-expandable', { hasText: /^drag$/i }).first();
    const figure = page.locator('#content a.nutshell-expandable', { hasText: 'Figure 4-2' }).first();
    await term.click();
    await figure.click();
    await page.locator('#content .nutshell-bubble-overflow-section').nth(1).waitFor();
    await term.scrollIntoViewIfNeeded();
    await page.screenshot({ path: out(`${scheme}-term`) });
    await figure.scrollIntoViewIfNeeded();
    await page.screenshot({ path: out(`${scheme}-figure`) });
    await page.getByRole('searchbox', { name: 'Search the handbooks' }).fill('density altitude');
    await page.locator('#search-results .result-hit a.nutshell-expandable').first().click();
    await page.locator('#search-results .nutshell-bubble-overflow-section').first().waitFor();
    await page.screenshot({ path: out(`${scheme}-search`) });
  }
});
