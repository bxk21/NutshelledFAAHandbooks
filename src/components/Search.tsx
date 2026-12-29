import { useEffect, useRef, useState } from 'preact/hooks';
import { normalize } from '../lib/nutshell-match.mjs';
import { loadOtherNames, loadPagefind, loadSymbols } from '../lib/pagefind';
import { closeBubblesIn, hitsFrom, holdsOtherName, renderHits } from '../lib/search-results';
import * as address from '../lib/search-url';
import { targetOf } from '../lib/sections';

interface Props {
  /** Handbook short titles, matching each page's data-pagefind-filter="handbook". */
  filters: string[];
}

/** Pages listed at first, and added by each "Show more". */
const PAGE_STEP = 8;

export default function Search({ filters }: Props) {
  const [query, setQuery] = useState('');
  const [handbook, setHandbook] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE_STEP);
  const bar = useRef<HTMLDivElement>(null);
  const pageTitle = useRef('');
  /** Where to scroll the results to once they are listed again. */
  const scrolled = useRef(0);

  const close = () => {
    setQuery('');
    address.close();
  };

  useEffect(() => {
    pageTitle.current = document.title;
    const follow = () => {
      const search = address.read();
      setQuery(search.term);
      if (search.term) setHandbook(filters.find((f) => f === search.handbook) ?? null);
      setShown(search.shown ?? PAGE_STEP);
      scrolled.current = search.scrolled ?? 0;
    };
    // Words typed before this script had loaded are in the box already.
    const typed = bar.current?.querySelector('input')?.value;
    if (typed && typed !== address.read().term) setQuery(typed);
    else follow();
    const onPopState = () => {
      if (!address.wasClosing()) follow();
    };
    addEventListener('popstate', onPopState);
    return () => removeEventListener('popstate', onPopState);
  }, []);

  // Find looks through one page, and this box through every handbook. Pressed again in the box, it is the browser's own.
  useEffect(() => {
    const isMac = /^Mac/.test(navigator.platform);
    const onKeyDown = (e: KeyboardEvent) => {
      const isFind = /^f$/i.test(e.key) && (isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.shiftKey && !e.altKey;
      const box = bar.current?.querySelector('input');
      if (!isFind || !box || document.activeElement === box) return;
      box.focus();
      if (document.activeElement !== box) return; // behind the open Options window
      e.preventDefault();
      box.select();
    };
    addEventListener('keydown', onKeyDown);
    return () => removeEventListener('keydown', onKeyDown);
  }, []);

  const followResult = (e: MouseEvent, results: HTMLElement) => {
    const link = e.target instanceof Element ? e.target.closest('a') : null;
    if (!link || link.classList.contains('nutshell-expandable')) return;
    address.keepScroll(results.scrollTop);
    const newTab = link.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey;
    if (newTab || link.origin !== location.origin || link.pathname !== location.pathname || !link.hash) return;
    // A section of the page already under the results: nothing needs loading.
    e.preventDefault();
    history.pushState(null, '', link.pathname + link.hash);
    setQuery('');
    targetOf(link.hash)?.scrollIntoView();
  };

  // The results sheet stops where the bar starts, whatever its height.
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--search-height', `${el.offsetHeight}px`);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = document.getElementById('search-results');
    if (!container) return;
    let list = container.querySelector<HTMLElement>('.result-list');
    let statusLine = container.querySelector<HTMLElement>('.search-status');
    if (!list || !statusLine) {
      statusLine = document.createElement('p');
      statusLine.className = 'search-status';
      statusLine.setAttribute('role', 'status');
      list = document.createElement('div');
      list.className = 'result-list';
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'chip show-more';
      more.textContent = 'Show more';
      more.addEventListener('click', () => setShown((n) => n + PAGE_STEP));
      const top = document.createElement('div');
      top.className = 'search-top';
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'chip';
      back.textContent = '← Back to the page';
      back.addEventListener('click', close);
      container.addEventListener('click', (e) => followResult(e, container));
      top.append(back);
      container.append(top, statusLine, list, more);
    }
    const term = query.trim();
    if (!term) {
      closeBubblesIn(list);
      list.replaceChildren();
      container.hidden = true;
      document.title = pageTitle.current;
      return;
    }

    let cancelled = false;
    const listEl = list;
    const statusEl = statusLine;
    const moreEl = container.querySelector<HTMLElement>('.show-more');
    (async () => {
      try {
        const pagefind = await loadPagefind();
        const search = await pagefind.debouncedSearch(term, handbook ? { filters: { handbook: [handbook] } } : {}, 200);
        if (!search || cancelled) return;
        const [symbols, otherNames, ...pages] = await Promise.all([loadSymbols(), loadOtherNames(), ...search.results.slice(0, shown).map((r) => r.data())]);
        const count = pages.length;
        // The glossary is so long that Pagefind can put it far down for a name one of its entries has.
        const isNamed = Object.values(otherNames).some((names) => names.some((n) => normalize(n) === normalize(term)));
        if (isNamed && !pages.some((p) => holdsOtherName(p, term, otherNames))) {
          const rest = await Promise.all(search.results.slice(shown).map((r) => r.data()));
          pages.push(...rest.filter((p) => holdsOtherName(p, term, otherNames)));
        }
        if (cancelled) return;
        const hits = hitsFrom(pages, term, symbols, otherNames);
        const found = search.results.length;
        const best = found > count ? ` These are the best ${count}.` : '';
        statusEl.textContent = hits.length ? `${found} page${found === 1 ? ' matches' : 's match'} “${term}”.${best} Tap a title to read it here.` : `Nothing matches “${term}”.`;
        if (moreEl) moreEl.hidden = found <= count;
        renderHits(container, listEl, hits);
      } catch {
        if (cancelled) return; // a later search has already said how it went
        statusEl.textContent = import.meta.env.DEV
          ? 'Search is available after `npm run build` (the index is built by Pagefind).'
          : 'Search could not load. Check your connection and try again.';
        if (moreEl) moreEl.hidden = true;
        container.hidden = false;
      }
      address.write({ term, handbook, shown });
      document.title = `“${term}” · Search · Nutshelled FAA Handbooks`;
      if (scrolled.current) container.scrollTop = scrolled.current;
      scrolled.current = 0;
    })();
    return () => {
      cancelled = true;
    };
  }, [query, handbook, shown]);

  const pick = (id: string | null) => {
    setHandbook(id);
    setShown(PAGE_STEP);
  };

  return (
    <div class="search" ref={bar} data-pagefind-ignore>
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <input
          type="search"
          name="search"
          placeholder="Search the handbooks"
          aria-label="Search the handbooks"
          autocomplete="off"
          enterkeyhint="search"
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setShown(PAGE_STEP);
            if (!e.currentTarget.value.trim()) address.close();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close();
          }}
        />
        <div class="chips" role="group" aria-label="Limit to a handbook">
          <button type="button" class="chip" aria-pressed={handbook === null} onClick={() => pick(null)}>
            All
          </button>
          {filters.map((f) => (
            <button type="button" class="chip" key={f} aria-pressed={handbook === f} onClick={() => pick(f)}>
              {f}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
