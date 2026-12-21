// The parts of public/vendor/nutshell.min.js (a classic script) that the site calls.
interface NutshellExpandable extends HTMLAnchorElement {
  isOpen: boolean;
  close: () => void;
}

interface NutshellApi {
  setOptions: (options: { startOnLoad?: boolean; dontEmbedHeadings?: boolean; lang?: string }) => void;
  start: (el?: Element) => void;
  convertLinksToExpandables: (dom: Element) => void;
  htmlCache: Record<string, string>;
  _nutshellsOpen: number;
  promisePurifiedHTMLFromURL: (url: string) => Promise<string>;
}

declare const Nutshell: NutshellApi;

interface Window {
  Nutshell: NutshellApi;
}
