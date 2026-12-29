import { expect, test } from '@playwright/test';

const CHAPTER = '/phak/04-principles-of-flight';

// Sideways scrolling is measured against clientWidth: a phone's innerWidth grows with a page that is too wide.

test('a saved theme applies before first paint and the toggle saves the other', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('theme', 'dark');
      sessionStorage.setItem('seeded', '1');
    }
    // Nothing paints before <body> exists, so the theme must already be set when it is parsed.
    new MutationObserver((records, observer) => {
      if (records.some((r) => [...r.addedNodes].some((n) => n.nodeName === 'BODY'))) {
        document.documentElement.dataset.themeAtBody = document.documentElement.dataset.theme ?? 'none';
        observer.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(CHAPTER);
  await expect(page.locator('html')).toHaveAttribute('data-theme-at-body', 'dark');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(21, 23, 26)');

  await page.getByRole('button', { name: 'Light theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('the header takes one row, or two on a phone', async ({ page, isMobile }) => {
  await page.goto(CHAPTER);
  const tops = await page.locator('.site-header > *').evaluateAll((all) => all.map((el) => {
    const box = el.getBoundingClientRect();
    return Math.round((box.top + box.bottom) / 2);
  }));
  expect(new Set(tops).size).toBe(isMobile ? 2 : 1);
});

test('figures stay on a light card in dark mode and are dimmed, not inverted', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(CHAPTER);
  const figure = page.locator('figure').first();
  expect(await figure.locator('p').evaluate((p) => getComputedStyle(p).backgroundColor)).toBe('rgb(255, 255, 255)');
  expect(await figure.locator('img').evaluate((img) => getComputedStyle(img).filter)).toBe('brightness(0.88)');
});

test('an acronym opens its explanation, which links on to a chapter', async ({ page }) => {
  await page.goto('/phak/12-weather-theory');
  const acronym = page.locator('#content a.nutshell-expandable[href^="/acronyms#"]').first();
  await acronym.click();
  const bubble = page.locator('#content .nutshell-bubble').first();
  await expect(bubble).toContainText('Read more:');
  await bubble.locator('p', { hasText: 'Read more:' }).locator('a.nutshell-expandable').first().click();
  await expect(bubble.locator('.nutshell-bubble').first()).toContainText(/\w{4}/);
});

test('a V-speed keeps its subscript and opens its definition', async ({ page }) => {
  await page.goto('/phak/08-flight-instruments');
  const speed = page.locator('#content a.nutshell-expandable:has(sub)').first();
  await expect(speed.locator('sub')).toHaveText(/^[A-Z0-9]+$/);
  await speed.click();
  await expect(page.locator('#content .nutshell-bubble').first()).toContainText(/speed/i);
});

test('chapters named in the text link to them', async ({ page }) => {
  await page.goto('/phak/05-aerodynamics-of-flight');
  await expect(page.locator('#content a[href^="/phak/"][href*="#Introduction"]').first()).toBeAttached();
});

test('every chapter is listed on the home page', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main a[href^="/phak/"]')).toHaveCount(20);
  await expect(page.locator('main a[href^="/afh/"]')).toHaveCount(18);
  await expect(page.locator('main a[href^="/ifh/"]')).toHaveCount(15);
  await expect(page.locator('main a[href^="/awh/"]')).toHaveCount(35);
  for (const shared of ['/glossary', '/acronyms']) await expect(page.locator(`main a[href="${shared}"]`)).toBeVisible();
});

test('an appendix named in a chapter opens in place, and has its own page', async ({ page }) => {
  await page.goto('/phak/14-airport-operations');
  const link = page.locator('#content a.nutshell-expandable', { hasText: /^:?Appendix C$/ }).first();
  await link.click();
  await expect(page.locator('#content .nutshell-bubble').first().locator('img[src*="figure-C-1"]')).toBeVisible();
  await page.goto('/phak/appendix-c-airport-signs-and-markings');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Appendix C: Airport Signs and Markings');
  // The key to the numbers in Figure C-2 is on the second of its two pages.
  await expect(page.locator('#figure-C-2 img')).toHaveCount(2);
});

for (const path of ['phak/appendix-a-performance-data-for-cessna-model-172r-and-challenger-605', 'phak/appendix-b-acronyms-abbreviations-and-notam-contractions', 'ifh/appendix-a-clearance-shorthand', 'ifh/appendix-b-instrument-training-lesson-guide']) {
  test(`${path} stays inside the page`, async ({ page }) => {
    await page.goto(`/${path}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone layout');

  test('the page does not scroll sideways', async ({ page }) => {
    await page.goto(CHAPTER);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('expandables, the search box and the chips are at least 44px tall to a finger', async ({ page }) => {
    await page.goto(CHAPTER);
    const heights = await page.evaluate(() =>
      [...document.querySelectorAll('#content a.nutshell-expandable, .search input, .chip')].filter((el) => el.checkVisibility()).map((el) => {
        // An expandable's target is its ::after box, which overhangs the word.
        const after = getComputedStyle(el, '::after');
        const overhang = after.content === 'none' ? 0 : -(parseFloat(after.top) + parseFloat(after.bottom));
        return el.getBoundingClientRect().height + Math.max(0, overhang);
      }),
    );
    expect(heights.length).toBeGreaterThan(10);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  });

  test('a tap just above a glossary term still opens it', async ({ page }) => {
    await page.goto(CHAPTER);
    const term = page.locator('#content a.nutshell-expandable', { hasText: /^drag$/i }).first();
    await term.scrollIntoViewIfNeeded();
    const box = await term.boundingBox();
    if (!box) throw new Error('term not laid out');
    await page.touchscreen.tap(box.x + box.width / 2, box.y - 8);
    await expect(term).toHaveAttribute('mode', 'open');
  });

  test('the search bar is fixed to the bottom of the screen', async ({ page }) => {
    await page.goto(CHAPTER);
    const box = await page.locator('.search').boundingBox();
    const viewport = page.viewportSize();
    expect(box && viewport && Math.round(box.y + box.height)).toBe(viewport?.height);
  });

  test('tapping a glossary term opens its definition in place', async ({ page }) => {
    await page.goto(CHAPTER);
    await page.locator('#content a.nutshell-expandable', { hasText: /^drag$/i }).first().tap();
    await expect(page.locator('#content .nutshell-bubble').first()).toContainText(/force/i);
  });

  test('a figure links to its full-size image for pinch zoom', async ({ page }) => {
    await page.goto(CHAPTER);
    const href = await page.locator('figure a.figure-zoom').first().getAttribute('href');
    expect(href).toMatch(/\.webp$/);
    const response = await page.request.get(href ?? '');
    expect(response.headers()['content-type']).toBe('image/webp');
  });
});

test('every handbook opens the shared glossary and acronyms', async ({ page }) => {
  await page.goto('/afh/09-approaches-and-landings');
  await expect(page.locator('header a[href="/glossary"]')).toBeVisible();
  const speed = page.locator('#content a.nutshell-expandable:has(sub)', { hasText: 'VSO' }).first();
  await speed.scrollIntoViewIfNeeded();
  await speed.click();
  await expect(page.locator('#content .nutshell-bubble').first()).toContainText(/stall/i);
  await page.goto('/acronyms');
  await expect(page.locator('main a[href^="/glossary#"]').first()).toBeVisible();
});

test('a glossary entry says whose words it is, and keeps the subscripts in its links', async ({ page }) => {
  await page.goto('/glossary#vx');
  const note = page.locator('h3#vx ~ ins > p', { hasText: 'Site note:' }).first();
  await expect(note).toContainText('steeper');
  await expect(page.locator('h3#vx + p small.from')).toHaveText('(PHAK, AFH)');
  await note.locator('a.nutshell-expandable', { hasText: 'VY' }).click();
  await expect(page.locator('#content .nutshell-bubble').first()).toContainText('rate-of-climb');
  const derivation = page.locator('.read-more a.nutshell-expandable', { hasText: 'Derivation of VMC' }).first();
  await expect(derivation.locator('sub')).toHaveText('MC');
});

for (const [scheme, background] of [['light', 'rgb(230, 240, 252)'], ['dark', 'rgb(26, 42, 64)']] as const) {
  test(`this site's own words are in a blue box, in a bubble too (${scheme})`, async ({ page }) => {
    const color = (el: Element) => getComputedStyle(el).backgroundColor;
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/phak/08-flight-instruments');
    expect(await page.locator('h4 ins, h3 ins', { hasText: '(Inclinometer)' }).first().evaluate(color)).toBe(background);
    const speed = page.locator('#content a.nutshell-expandable:has(sub)').first();
    await speed.click();
    const from = page.locator('#content .nutshell-bubble ins', { hasText: 'PHAK' }).first();
    await expect(from).toBeVisible();
    expect(await from.evaluate(color)).toBe(background);
    // A figure's card is light in both themes, and so is a box on it.
    await page.goto('/phak/07-aircraft-systems');
    expect(await page.locator('#figure-7-48 ins').evaluate(color)).toBe('rgb(230, 240, 252)');
  });
}

test('the page has a tab icon', async ({ page }) => {
  await page.goto('/');
  const icons = await page.locator('head link[rel$="icon"]').evaluateAll((all) => all.map((l) => (l as HTMLLinkElement).href));
  expect(icons).toHaveLength(3);
  for (const icon of icons) expect((await page.request.get(icon)).ok()).toBe(true);
});
