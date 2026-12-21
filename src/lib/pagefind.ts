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

/** Loads the index script built by `pagefind --site dist` (absent in `astro dev`). */
export function loadPagefind(): Promise<PagefindApi> {
  // A variable keeps Vite from trying to bundle a file that only exists after the build.
  const path = '/pagefind/pagefind.js';
  loading ??= import(/* @vite-ignore */ path).then(async (pagefind: PagefindApi) => {
    await pagefind.init();
    return pagefind;
  });
  return loading;
}
