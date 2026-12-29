// Keeps the search in the address, as ?search=lift&handbook=PHAK after the
// page it was made on. The page stays loaded under the results, so Back only
// has to hide them. A search is one step in the history however much is typed.

export interface Search {
  term: string;
  /** Short title of the handbook searched, or null for all. */
  handbook: string | null;
  /** Pages listed so far. */
  shown?: number;
}

/** Kept with the history entry, not in the address: it means nothing to someone sent the link. */
interface Kept {
  /** The entry before this one is the page without the search. */
  pushed?: boolean;
  shown?: number;
  /** How far down the results the reader was when they opened one. */
  scrolled?: number;
}

const kept = (): Kept => (history.state as Kept | null) ?? {};
const params = () => new URLSearchParams(location.search);

export const isSearching = () => params().has('search');

export function read(): Search & Pick<Kept, 'scrolled'> {
  const { shown, scrolled } = kept();
  return { term: params().get('search') ?? '', handbook: params().get('handbook'), shown, scrolled };
}

// history.back() takes effect later. A search typed before it does has to wait,
// or it would be written to the entry being left.
let closing = false;
let next: Search | undefined;

export function write(search: Search) {
  if (closing) {
    next = search;
    return;
  }
  const { term, handbook, shown } = search;
  const url = new URL(location.href);
  url.searchParams.set('search', term);
  if (handbook) url.searchParams.set('handbook', handbook);
  else url.searchParams.delete('handbook');
  if (!isSearching()) history.pushState({ pushed: true, shown } satisfies Kept, '', url);
  else if (url.href !== location.href || kept().shown !== shown) history.replaceState({ pushed: kept().pushed, shown } satisfies Kept, '', url);
}

/** Takes the search out of the address, leaving no second copy of the page in the history. */
export function close() {
  next = undefined;
  if (closing || !isSearching()) return;
  if (kept().pushed) {
    closing = true;
    history.back();
    return;
  }
  const url = new URL(location.href);
  url.searchParams.delete('search');
  url.searchParams.delete('handbook');
  history.replaceState(null, '', url);
}

/** On popstate: whether it was close() that went back, rather than the reader. */
export function wasClosing() {
  if (!closing) return false;
  closing = false;
  if (next) write(next);
  next = undefined;
  return true;
}

export function keepScroll(scrolled: number) {
  history.replaceState({ ...kept(), scrolled } satisfies Kept, '');
}
