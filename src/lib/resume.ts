// Remembers where the reader stopped on each page, in this browser only.
//
// A place is kept as "this far through the third block after this heading",
// not as a scroll distance, which means nothing once the phone is turned, the
// text size changes or a bubble is opened.
import { showNote } from './note';
import { showInAddress, targetOf } from './sections';
import { marked, pieces } from './subscript.mjs';

interface Place {
  /** Id of the heading above, or '' before the first one. */
  heading: string;
  /** That heading's words, for the list on the home page, with a subscript as V_X. */
  section: string;
  /** Blocks (paragraphs, figures, lists) after the heading. */
  after: number;
  /** How much of the block had been scrolled past, from 0 to 1. */
  part: number;
  /** When, in milliseconds. */
  at: number;
}

const SETTING = 'resume';
const PLACES = 'places';
const RECENT = 3;

// Storage can be blocked altogether; the site then works without a memory.
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** On unless the reader has turned it off. */
export const isOn = () => read(SETTING) !== 'off';

export function turn(on: boolean) {
  try {
    if (on) {
      localStorage.removeItem(SETTING);
    } else {
      localStorage.setItem(SETTING, 'off');
      localStorage.removeItem(PLACES);
    }
  } catch {}
  listRecent();
}

function places(): Record<string, Place> {
  try {
    return JSON.parse(read(PLACES) ?? '{}');
  } catch {
    return {};
  }
}

/** The chapter, glossary or acronym page being read; null on the home page. */
const article = () => document.querySelector<HTMLElement>('#content > article[data-pagefind-body]');
const isHeading = (el: Element) => /^H[2-6]$/.test(el.tagName) && el.id !== '';

function here(page: HTMLElement): Place {
  const blocks = [...page.children];
  const visible = blocks.findIndex((b) => b.getBoundingClientRect().bottom > 1);
  const at = visible < 0 ? blocks.length - 1 : visible; // only the footer is on the screen
  let from = at;
  while (from > 0 && !isHeading(blocks[from])) from--;
  const heading = isHeading(blocks[from]) ? blocks[from] : null;
  const box = blocks[at].getBoundingClientRect();
  // An open bubble makes its paragraph taller, so go back to where the paragraph starts.
  const part = blocks[at].querySelector('.nutshell-bubble') ? 0 : Math.min(1, Math.max(0, -box.top / box.height));
  return { heading: heading?.id ?? '', section: heading ? marked(heading.innerHTML) : '', after: at - from, part, at: Date.now() };
}

function save(place: Place) {
  if (!isOn()) return;
  try {
    localStorage.setItem(PLACES, JSON.stringify({ ...places(), [location.pathname]: place }));
  } catch {}
}

function goTo(page: HTMLElement, { heading, after, part }: Place): boolean {
  if (!heading && !after) return false; // the top
  const blocks = [...page.children];
  const from = heading ? blocks.findIndex((b) => b.id === heading) : 0;
  if (from < 0) return false; // a new edition no longer has the section
  const box = blocks[Math.min(from + after, blocks.length - 1)].getBoundingClientRect();
  scrollTo({ top: scrollY + box.top + part * box.height, behavior: 'instant' });
  return true;
}

function offerTop() {
  showNote('This is where you stopped reading.', {
    label: 'Start from the top',
    onClick: () => scrollTo({ top: 0, behavior: 'instant' }),
  });
}

/** Goes back to the saved place, then keeps it up to date. */
export function resume() {
  const page = article();
  if (!page) return;
  // A link to a section wins, and the browser itself handles Back and Reload.
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const place = places()[location.pathname];
  if (isOn() && place && location.hash.length < 2 && visit?.type === 'navigate' && scrollY === 0 && goTo(page, place)) offerTop();

  // Following a link to look something up does not lose the place already kept
  // here, until the reader has read on a screen's height from where it led.
  let lookedUp = place && visit?.type === 'navigate' ? targetOf(location.hash) : null;
  const keep = (at: Place) => {
    if (lookedUp && Math.abs(lookedUp.getBoundingClientRect().top) < innerHeight) return;
    lookedUp = null;
    save(at);
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  addEventListener('scroll', () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      const at = here(page);
      showInAddress(at.heading);
      keep(at);
    }, 300);
  }, { passive: true });
  // The last moments a phone reports before it closes a tab.
  addEventListener('pagehide', () => keep(here(page)));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') keep(here(page));
  });
}

function sub(text: string) {
  const el = document.createElement('sub');
  el.textContent = text;
  return el;
}

/** Fills "Continue reading" on the home page. */
export function listRecent() {
  const nav = document.getElementById('continue');
  const list = nav?.querySelector('ul');
  if (!nav || !list) return;
  const chapters = [...document.querySelectorAll<HTMLAnchorElement>('[data-book] a')];
  const items = Object.entries(isOn() ? places() : {})
    .sort(([, a], [, b]) => b.at - a.at)
    .flatMap(([path, { section }]) => {
      const chapter = chapters.find((a) => a.pathname === path);
      if (!chapter) return []; // no longer on the site
      const link = document.createElement('a');
      link.href = path;
      link.textContent = `${chapter.closest<HTMLElement>('[data-book]')?.dataset.book} ${chapter.textContent}`.trim();
      const item = document.createElement('li');
      item.append(link);
      if (section) item.append(', at “', ...pieces(section).map(([text, isSub]) => (isSub ? sub(text) : text)), '”');
      return [item];
    });
  list.replaceChildren(...items.slice(0, RECENT));
  nav.hidden = items.length === 0;
}
