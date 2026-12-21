import { expect, test } from '@playwright/test';

const CHAPTER = '/phak/04-principles-of-flight';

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

test('figures stay on a light card in dark mode and are dimmed, not inverted', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(CHAPTER);
  const figure = page.locator('figure').first();
  expect(await figure.locator('p').evaluate((p) => getComputedStyle(p).backgroundColor)).toBe('rgb(255, 255, 255)');
  expect(await figure.locator('img').evaluate((img) => getComputedStyle(img).filter)).toBe('brightness(0.88)');
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone layout');

  test('the page does not scroll sideways', async ({ page }) => {
    await page.goto(CHAPTER);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('expandables, the search box and the chips are at least 44px tall to a finger', async ({ page }) => {
    await page.goto(CHAPTER);
    const heights = await page.evaluate(() =>
      [...document.querySelectorAll('#content a.nutshell-expandable, .search input, .chip')].map((el) => {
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
