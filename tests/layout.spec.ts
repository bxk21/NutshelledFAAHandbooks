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
  await page.goto('/glossary#best-angle-of-climb-vx');
  const entry = page.locator('h3#best-angle-of-climb-vx');
  const note = entry.locator('xpath=following-sibling::ins[1]/p[1]');
  await expect(note).toContainText('steeper');
  await expect(note).not.toContainText('note:');
  await expect(entry.locator('xpath=following-sibling::p[1]')).toContainText('V is for velocity');
  const from = entry.locator('xpath=following-sibling::p[2]').locator('small.from');
  await expect(from).toHaveText('(PHAK, AFH)');
  await expect(page.locator('ins .from')).toHaveCount(0);
  await expect(from.locator('a').first()).toHaveAttribute('href', '/phak/glossary#vx');
  await note.locator('a.nutshell-expandable', { hasText: 'VY' }).click();
  await expect(page.locator('#content .nutshell-bubble').first()).toContainText('rate-of-climb');
  const derivation = page.locator('.read-more a.nutshell-expandable', { hasText: 'Derivation of VMC' }).first();
  await expect(derivation.locator('sub')).toHaveText('MC');
});

test('another name in the glossary is one line that opens the full entry', async ({ page }) => {
  await page.goto('/glossary#va');
  const line = page.locator('#va').locator('xpath=..');
  await expect(line).toBeInViewport();
  await expect(line).toHaveText(/^VA \(:?Maneuvering speed\) V is for velocity/);
  await expect(line.locator('h3')).toHaveText('VA');
  await expect(line.locator('h3 ins')).toHaveCount(0);
  await line.locator('a.nutshell-expandable').click();
  await expect(line.locator('.nutshell-bubble').first()).toContainText('design maneuvering speed');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('what the letters stand for is in the line of the heading, under both names', async ({ page, isMobile }) => {
  await page.goto('/glossary');
  const sameLine = (heading: string, words: string) =>
    page.locator(heading).evaluate((h, w) => {
      const p = [...(h.parentElement?.querySelectorAll('[data-letters]') ?? [])].find((el) => el.textContent === w && h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
      const [a, b] = [h.getClientRects()[0], p?.getClientRects()[0]];
      return b !== undefined && a.top < b.bottom && b.top < a.bottom && b.left > a.left;
    }, words);
  expect(await sameLine('#vne', 'Velocity to Never Exceed')).toBe(true);
  if (!isMobile) expect(await sameLine('#takeoff-decision-speed-v1', 'Velocity 1 of a takeoff, to decide by')).toBe(true); // a phone's line is too short
  await page.locator('#v1').locator('xpath=..').locator('a.nutshell-expandable').click();
  await expect(page.locator('#v1').locator('xpath=..').locator('.nutshell-bubble').first()).toContainText('Velocity 1 of a takeoff');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('a bubble starts with the heading of its section, as formatted there, which links to it', async ({ page }) => {
  await page.goto('/glossary');
  await page.locator('#v1').locator('xpath=..').locator('a.nutshell-expandable').click();
  const bubble = page.locator('#v1').locator('xpath=..').locator('.nutshell-bubble').first();
  const heading = bubble.locator('.nutshell-bubble-heading');
  await expect(heading).toHaveText('Takeoff decision speed (V1)');
  await expect(heading.locator('sub')).toHaveText('1');
  await expect(heading.locator('a')).toHaveAttribute('href', /\/glossary#takeoff-decision-speed-v1$/);
  await expect(bubble.locator('[data-letters]')).toHaveCSS('display', 'inline');
  await expect(bubble.locator('.nutshell-bubble-from')).toHaveCount(0);

  await page.goto('/phak/05-aerodynamics-of-flight');
  await page.locator('#content a.nutshell-expandable[href*="#start=figure"]').first().click();
  await expect(page.locator('#content .nutshell-bubble-from').first()).toBeVisible();
  await expect(page.locator('#content .nutshell-bubble-heading')).toHaveCount(0);
});

test('the bubble of a whole page starts with its title, which links to it', async ({ page }) => {
  await page.goto('/awh/02-aviation-weather-service-program');
  await page.locator('#content a.nutshell-expandable[href="/awh/appendix-g-websites#AppendixGWebsites"]').first().click();
  const title = page.locator('#content .nutshell-bubble-heading a').first();
  await expect(title).toHaveText('Appendix G: Websites');
  await expect(title).toHaveAttribute('href', /\/awh\/appendix-g-websites#AppendixGWebsites$/);
});

test('the bubble of an entry stops above another name that follows it', async ({ page }) => {
  await page.goto('/glossary', { waitUntil: 'domcontentloaded' });
  expect(await page.locator('#vmc-minimum-control-airspeed ~ .see > h3').first().getAttribute('id')).toBe('vmd');
  await page.goto('/afh/13-transition-to-multiengine-airplanes');
  await page.locator('#content a.nutshell-expandable[href^="/glossary#VMC"]').first().click();
  const bubble = page.locator('#content .nutshell-bubble').first();
  await expect(bubble).toContainText('Minimum control airspeed');
  await expect(bubble).not.toContainText('Minimum drag');
});

test('a source opens the entry in that handbook’s own glossary, whose words open the shared one', async ({ page }) => {
  await page.goto('/glossary#lift');
  await page.locator('h3#lift + p small.from a', { hasText: 'PHAK' }).click();
  await expect(page).toHaveURL(/\/phak\/glossary#lift$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('PHAK Glossary');
  await expect(page.locator('#lift')).toBeInViewport();
  await expect(page.locator('#content a.nutshell-expandable[href^="/glossary#"]').first()).toBeAttached();
  await expect(page.locator('#content a[href^="/phak/glossary"]')).toHaveCount(0);
});

test('search leaves out what only links to another entry', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('searchbox').fill('TRSA');
  await expect(page.locator('.search-status')).toContainText('“TRSA”');
  await expect(page.locator('.result-list a[href="/glossary#terminal-radar-service-areas-trsa"]')).toHaveCount(1);
  await expect(page.locator('.result-list a[href="/acronyms#in-the-faa-glossary"]')).toHaveCount(0);
});

test('Ctrl+F goes to the search box, and pressed again is left to the browser', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no keyboard');
  await page.goto('/glossary');
  const box = page.getByRole('searchbox');
  await box.fill('lift');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0); // the page's scripts are running
  await box.blur();
  // The page's own listener was added first, so by now it has decided.
  await page.evaluate(() => addEventListener('keydown', (e) => {
    if (e.key === 'f') document.documentElement.dataset.taken = `${document.documentElement.dataset.taken ?? ''} ${e.defaultPrevented}`;
  }));
  await page.keyboard.press('ControlOrMeta+f');
  await expect(box).toBeFocused();
  expect(await box.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0))).toBe('lift');
  await page.keyboard.press('ControlOrMeta+f');
  await expect(page.locator('html')).toHaveAttribute('data-taken', ' true false');
  await page.locator('#options-button').click(); // its window covers the box
  await page.keyboard.press('ControlOrMeta+f');
  await expect(page.locator('html')).toHaveAttribute('data-taken', ' true false false');
});

test('search finds the shared glossary only, by either name', async ({ page }) => {
  await page.goto('/');
  for (const [term, entry] of [['GPS', 'Global positioning system (GPS)'], ['VA', 'Maneuvering speed (VA)'], ['tailwheel aircraft', 'Conventional landing gear'], ['standard day', 'Standard atmosphere']]) {
    await page.getByRole('searchbox').fill(term);
    await expect(page.locator('.search-status')).toContainText(`“${term}”`);
    // VA is volcanic ash too, on the acronym page.
    await expect.poll(async () => (await page.locator('.result-source').allTextContents()).slice(0, 2)).toContain(`Glossary › ${entry}`);
    await expect(page.locator('.result-source', { hasText: 'PHAK Glossary' })).toHaveCount(0);
  }
});

for (const [scheme, background] of [['light', 'rgb(230, 240, 252)'], ['dark', 'rgb(26, 42, 64)']] as const) {
  test(`this site's own words are in a blue box, in a bubble too (${scheme})`, async ({ page }) => {
    const color = (el: Element) => getComputedStyle(el).backgroundColor;
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/phak/08-flight-instruments');
    expect(await page.locator('h4 ins, h3 ins', { hasText: '(Inclinometer)' }).first().evaluate(color)).toBe(background);
    const speed = page.locator('#content a.nutshell-expandable:has(sub)').first();
    await speed.click();
    const ours = page.locator('#content .nutshell-bubble ins').first();
    await expect(ours).toContainText('Velocity');
    expect(await ours.evaluate(color)).toBe(background);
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
