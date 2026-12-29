// The parts of Pagefind's browser API (dist/pagefind/pagefind.js) used here.
export interface PagefindSubResult {
  title: string;
  url: string;
  excerpt: string;
  /** One entry per matched word in this section, scored by Pagefind. */
  weighted_locations?: { weight: number; balanced_score: number; location: number }[];
}

export interface PagefindResultData {
  url: string;
  excerpt: string;
  meta: { title?: string };
  filters: Record<string, string[]>;
  sub_results: PagefindSubResult[];
}

export interface PagefindResult {
  id: string;
  data: () => Promise<PagefindResultData>;
}

export interface PagefindApi {
  init: () => Promise<void>;
  debouncedSearch: (
    term: string,
    options?: { filters?: Record<string, string[]> },
    debounceMs?: number,
  ) => Promise<{ results: PagefindResult[] } | null>;
}

let loading: Promise<PagefindApi> | undefined;
let attempts = 0;

/** Loads the index script built by `pagefind --site dist` (absent in `astro dev`). */
export function loadPagefind(): Promise<PagefindApi> {
  // A variable keeps Vite from trying to bundle a file that only exists after the build.
  // A browser remembers that a module failed to load, so each retry needs its own address.
  const path = `/pagefind/pagefind.js${attempts ? `?retry=${attempts}` : ''}`;
  loading ??= import(/* @vite-ignore */ path).then(async (pagefind: PagefindApi) => {
    await pagefind.init();
    return pagefind;
  });
  // A dropped connection must not be the answer to every later search.
  loading.catch(() => {
    loading = undefined;
    attempts += 1;
  });
  return loading;
}

type BySection = Record<string, string[]>;
const lists = new Map<string, Promise<BySection>>();

/** A list written by scripts/build-subscripts.mjs. Without it, results still show. */
function loadList(address: string): Promise<BySection> {
  const list = lists.get(address) ?? fetch(address).then((r) => (r.ok ? r.json() : {})).catch(() => {
    lists.delete(address);
    return {};
  });
  lists.set(address, list);
  return list;
}

/** Which plain letters in a result are a symbol with a subscript. */
export const loadSymbols = () => loadList('/subscripts.json');
/** Which glossary entries are also listed under another name. */
export const loadOtherNames = () => loadList('/other-names.json');
