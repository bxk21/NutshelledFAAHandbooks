import { defineConfig, devices } from '@playwright/test';

// Runs against the built site (`npm run build` first): search needs the
// Pagefind index, which only exists in dist/.
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  expect: { timeout: 15_000 }, // the search index can take a while to load on a busy machine
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4329' },
  webServer: {
    // --ignore-lock keeps the server in the foreground; without it Astro 7
    // moves itself to the background when an AI agent runs it, and Playwright
    // reads the exit as a crash.
    command: 'astro preview --port 4329 --ignore-lock',
    url: 'http://localhost:4329/',
    reuseExistingServer: false,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // Chromium with a phone's screen, touch and user agent (WebKit is not installed here).
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});
