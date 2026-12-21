// Risk 3 from the prototype brief: is calling Nutshell.start(container) on every
// re-render of the search results safe? These tests show what goes wrong when
// it is, and that the site's renderer (src/lib/search-results.ts) avoids it.
import { expect, test, type Page } from '@playwright/test';

const CHAPTER = '/phak/04-principles-of-flight';

async function search(page: Page, query: string) {
  await page.getByRole('searchbox', { name: 'Search the handbooks' }).fill(query);
  await expect(page.locator('#search-results .search-status')).toContainText(query);
}

async function makeResults(page: Page) {
  // A results list built the way a naive renderer would: new HTML, then start().
  await page.evaluate(() => {
    const results = document.getElementById('search-results');
    if (!results) throw new Error('no #search-results');
    results.hidden = false;
    results.innerHTML = '<p><a href="/phak/glossary#Lift">:Lift</a></p>';
  });
}

test.describe('calling Nutshell.start() again on the results', () => {
  test.skip(({ isMobile }) => isMobile, 'behaviour of the library, not the layout');

  test('adds another copy of Nutshell’s stylesheet each time', async ({ page }) => {
    await page.goto(CHAPTER);
    const styles = () => page.evaluate(() => document.head.querySelectorAll('style').length);
    const before = await styles();
    await makeResults(page);
    await page.evaluate(() => Nutshell.start(document.getElementById('search-results') ?? undefined));
    await page.evaluate(() => Nutshell.start(document.getElementById('search-results') ?? undefined));
    expect(await styles()).toBe(before + 2);
  });

  test('does not convert a link twice', async ({ page }) => {
    await page.goto(CHAPTER);
    await makeResults(page);
    for (let i = 0; i < 3; i++) await page.evaluate(() => Nutshell.start(document.getElementById('search-results') ?? undefined));
    await expect(page.locator('#search-results .nutshell-expandable')).toHaveCount(1);
    await expect(page.locator('#search-results .nutshell-ball-up')).toHaveCount(1);
  });

  test('breaks links back into the chapter, because it re-caches the page as the results list', async ({ page }) => {
    await page.goto(CHAPTER);
    await makeResults(page);
    await page.evaluate(() => Nutshell.start(document.getElementById('search-results') ?? undefined));
    await page.locator('#search-results').evaluate((el) => el.setAttribute('hidden', ''));
    await page.locator('#content a.nutshell-expandable', { hasText: 'Figure 4-1' }).first().click();
    const section = page.locator('#content .nutshell-bubble .nutshell-bubble-overflow-section').first();
    await expect(section).toContainText("there's no paragraph that has the text");
    await expect(section.locator('img[src*="figure-4-1"]')).toHaveCount(0);
    // Control: without the second start(), the same link opens the figure.
    await page.reload();
    await page.locator('#content a.nutshell-expandable', { hasText: 'Figure 4-1' }).first().click();
    await expect(page.locator('#content .nutshell-bubble-overflow-section img[src*="figure-4-1"]').first()).toBeVisible();
  });

  test('forgets bubbles that are still open, so "close all" miscounts', async ({ page }) => {
    await page.goto(CHAPTER);
    await page.locator('#content a.nutshell-expandable', { hasText: 'Figure 4-1' }).first().click();
    await page.locator('#content a.nutshell-expandable', { hasText: 'Figure 4-2' }).first().click();
    expect(await page.evaluate(() => Nutshell._nutshellsOpen)).toBe(2);
    await makeResults(page);
    await page.evaluate(() => Nutshell.start(document.getElementById('search-results') ?? undefined));
    expect(await page.evaluate(() => Nutshell._nutshellsOpen)).toBe(0);
    await expect(page.locator('#content .nutshell-bubble')).toHaveCount(2);
  });
});

test.describe('the site’s search results', () => {
  test('rank a page’s sections by relevance, not page order', async ({ page }) => {
    await page.goto('/');
    await search(page, 'Bernoulli principle');
    const chapterHits = page.locator('#search-results .result-hit', { hasText: 'Chapter 4' });
    await expect(chapterHits.first()).toContainText('Bernoulli’s Principle of Differential Pressure');
  });

  test('keep an open bubble open while the reader keeps typing', async ({ page }) => {
    await page.goto(CHAPTER);
    await search(page, 'Bernoulli');
    const hit = page.locator('#search-results .result-hit', { hasText: 'Bernoulli’s Principle of Differential Pressure' }).first();
    const key = await hit.getAttribute('data-key');
    await hit.locator('a.nutshell-expandable').click();
    await expect(hit.locator('.nutshell-bubble')).toBeVisible();

    await search(page, 'Bernoulli differential pressure');
    const same = page.locator(`#search-results .result-hit[data-key="${key}"]`);
    await expect(same, 'the refined query must still return this section').toHaveCount(1);
    await expect(same.locator('.nutshell-bubble')).toBeVisible();
    // The hit's own title link (the open bubble holds more expandables).
    const title = same.locator(':scope > p > a.nutshell-expandable');
    await expect(title).toHaveAttribute('mode', 'open');
    // Converted once: one set of animated dots, not one per render.
    await expect(title.locator('.nutshell-ball-up')).toHaveCount(1);
  });

  test('close open bubbles before removing a hit, so the open count stays right', async ({ page }) => {
    await page.goto(CHAPTER);
    await search(page, 'pressure');
    await page.locator('#search-results .result-hit a.nutshell-expandable').nth(0).click();
    await page.locator('#search-results .result-hit a.nutshell-expandable').nth(1).click();
    expect(await page.evaluate(() => Nutshell._nutshellsOpen)).toBe(2);
    await page.getByRole('searchbox', { name: 'Search the handbooks' }).fill('');
    await expect(page.locator('#search-results')).toBeHidden();
    expect(await page.evaluate(() => Nutshell._nutshellsOpen)).toBe(0);
  });

  test('a glossary hit opens its definition in place', async ({ page }) => {
    await page.goto('/');
    await search(page, 'hypoxia');
    const hit = page.locator('#search-results .result-hit', { hasText: 'Hypoxia' }).first();
    await hit.locator('a.nutshell-expandable').click();
    await expect(hit.locator('.nutshell-bubble')).toContainText('oxygen');
  });

  test('the handbook chips filter the results', async ({ page }) => {
    await page.goto('/');
    await search(page, 'lift');
    await page.getByRole('button', { name: 'PHAK' }).click();
    await expect(page.getByRole('button', { name: 'PHAK' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#search-results .result-hit').first()).toBeVisible();
  });
});

test.describe('fetching', () => {
  test.skip(({ isMobile }) => isMobile, 'network behaviour, not layout');

  test('opening several glossary terms downloads the glossary once', async ({ page }) => {
    await page.goto(CHAPTER);
    let fetches = 0;
    page.on('request', (r) => {
      if (new URL(r.url()).pathname === '/phak/glossary') fetches++;
    });
    for (const term of ['mass', 'drag', 'lift']) {
      await page.locator('#content a.nutshell-expandable', { hasText: new RegExp(`^${term}$`, 'i') }).first().click();
    }
    await expect(page.locator('#content .nutshell-bubble')).toHaveCount(3);
    await expect(page.locator('#content .nutshell-bubble').last()).toContainText(/\w/);
    expect(fetches).toBe(1);
  });

  test('what a cleared cache costs: one glossary download and sanitize', async ({ page }) => {
    await page.goto(CHAPTER);
    const cost = await page.evaluate(async () => {
      const url = new URL('/phak/glossary', location.href).href;
      Nutshell.htmlCache = {};
      const t0 = performance.now();
      const html = await Nutshell.promisePurifiedHTMLFromURL(url);
      const cold = performance.now() - t0;
      const t1 = performance.now();
      await Nutshell.promisePurifiedHTMLFromURL(url);
      const warm = performance.now() - t1;
      const entry = performance.getEntriesByName(url).at(-1) as PerformanceResourceTiming | undefined;
      return { cold, warm, kb: Math.round(html.length / 1024), transferKb: Math.round((entry?.encodedBodySize ?? 0) / 1024) };
    });
    test.info().annotations.push({
      type: 'cost',
      description: `cold ${cost.cold.toFixed(0)} ms, warm ${cost.warm.toFixed(1)} ms, ${cost.kb} KB sanitized, ${cost.transferKb} KB transferred`,
    });
    console.log(`cache cost: cold ${cost.cold.toFixed(0)} ms, warm ${cost.warm.toFixed(1)} ms, ${cost.kb} KB sanitized, ${cost.transferKb} KB transferred`);
    expect(cost.warm).toBeLessThan(cost.cold);
  });
});
