import { useEffect, useRef, useState } from 'preact/hooks';
import { loadPagefind, loadSymbols } from '../lib/pagefind';
import { closeBubblesIn, hitsFrom, renderHits } from '../lib/search-results';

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

  // Words typed before this script had loaded are in the box already.
  useEffect(() => {
    const typed = bar.current?.querySelector('input')?.value;
    if (typed) setQuery(typed);
  }, []);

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
      container.append(statusLine, list, more);
    }
    const term = query.trim();
    if (!term) {
      closeBubblesIn(list);
      list.replaceChildren();
      container.hidden = true;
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
        const [symbols, ...pages] = await Promise.all([loadSymbols(), ...search.results.slice(0, shown).map((r) => r.data())]);
        if (cancelled) return;
        const hits = hitsFrom(pages, term, symbols);
        const found = search.results.length;
        const best = found > pages.length ? ` These are the best ${pages.length}.` : '';
        statusEl.textContent = hits.length ? `${found} page${found === 1 ? ' matches' : 's match'} “${term}”.${best} Tap a title to read it here.` : `Nothing matches “${term}”.`;
        if (moreEl) moreEl.hidden = found <= pages.length;
        renderHits(container, listEl, hits);
      } catch {
        if (cancelled) return; // a later search has already said how it went
        statusEl.textContent = import.meta.env.DEV
          ? 'Search is available after `npm run build` (the index is built by Pagefind).'
          : 'Search could not load. Check your connection and try again.';
        if (moreEl) moreEl.hidden = true;
        container.hidden = false;
      }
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
          name="q"
          placeholder="Search the handbooks"
          aria-label="Search the handbooks"
          autocomplete="off"
          enterkeyhint="search"
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setShown(PAGE_STEP);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setQuery('');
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
