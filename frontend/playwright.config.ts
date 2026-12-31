import { defineConfig, devices } from '@playwright/test';

const ci = process.env.CI !== undefined;
// E2E_NO_WEBGL=1 runs the browsers without WebGL, as CI's headless Firefox does, so the game draws on a plain canvas.
const noWebGL = process.env.E2E_NO_WEBGL === '1';

export default defineConfig({
  testDir: './e2e',
  // The e2e folder's *.test.ts are unit tests of the specs' helpers, run by npm test.
  testMatch: '**/*.spec.ts',
  // Builds the server once; each worker then starts its own (e2e/fixtures.ts).
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  // Each worker plays on a server of its own. CI's 4 cores render WebGL in
  // software, where more pages at once starve each other (#22).
  workers: ci ? 2 : 4,
  forbidOnly: ci,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  // CI renders WebGL in software, where a frame can take a while.
  expect: { timeout: 15_000 },
  use: {
    viewport: { width: 640, height: 360 },
    trace: 'retain-on-failure',
  },
  projects: [
    // Two Chromium workers in CI slow the game itself down: ships fall short
    // of where the specs fly them, and banners end before they're checked.
    { name: 'chromium', ...(ci ? { workers: 1 } : {}), use: {
      ...devices['Desktop Chrome'],
      viewport: { width: 640, height: 360 },
      // The game plays music; keep test runs silent.
      launchOptions: { args: ['--mute-audio', ...(noWebGL ? ['--disable-3d-apis'] : [])] },
    } },
    { name: 'firefox', use: {
      ...devices['Desktop Firefox'],
      viewport: { width: 640, height: 360 },
      launchOptions: { firefoxUserPrefs: { 'media.volume_scale': '0.0', ...(noWebGL ? { 'webgl.disabled': true } : {}) } },
    } },
  ],
});
