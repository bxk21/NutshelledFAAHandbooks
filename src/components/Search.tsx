import { useEffect, useRef, useState } from 'preact/hooks';
import { loadPagefind } from '../lib/pagefind';
import { closeBubblesIn, hitsFrom, renderHits } from '../lib/search-results';

interface Props {
  /** Handbook short titles, matching each page's data-pagefind-filter="handbook". */
  filters: string[];
}

const MAX_PAGES = 8;

export default function Search({ filters }: Props) {
  const [query, setQuery] = useState('');
  const [handbook, setHandbook] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);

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
      container.append(statusLine, list);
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
    (async () => {
      try {
        const pagefind = await loadPagefind();
        const search = await pagefind.debouncedSearch(term, handbook ? { filters: { handbook: [handbook] } } : {}, 200);
        if (!search || cancelled) return;
        const pages = await Promise.all(search.results.slice(0, MAX_PAGES).map((r) => r.data()));
        if (cancelled) return;
        const hits = hitsFrom(pages);
        statusEl.textContent = hits.length ? `${search.results.length} page${search.results.length === 1 ? '' : 's'} match “${term}”. Tap a title to read it here.` : `Nothing matches “${term}”.`;
        renderHits(container, listEl, hits);
      } catch {
        statusEl.textContent = 'Search is available after `npm run build` (the index is built by Pagefind).';
        container.hidden = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [query, handbook]);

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
          onInput={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setQuery('');
          }}
        />
        <div class="chips" role="group" aria-label="Limit to a handbook">
          <button type="button" class="chip" aria-pressed={handbook === null} onClick={() => setHandbook(null)}>
            All
          </button>
          {filters.map((f) => (
            <button type="button" class="chip" key={f} aria-pressed={handbook === f} onClick={() => setHandbook(f)}>
              {f}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
