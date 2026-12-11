import { defineConfig } from '@playwright/test';

import { VIEWPORTS } from './screens.mjs';

// The plugin's Parallax screenshots, captured from the snapshot sandbox
// inside the pinned Playwright container (tools/visual/capture.mjs). It
// compares nothing; Parallax does.
if (process.env.MONOLYTICS_VISUAL_CONTAINER !== '1') {
  throw new Error(
    'Run node tools/visual/capture.mjs: it owns the pinned Playwright container.',
  );
}

const output = process.env.MONOLYTICS_VISUAL_OUTPUT ?? 'tmp/visual';

export default defineConfig({
  testDir: '.',
  testMatch: 'screens.spec.mjs',
  globalSetup: './log-in.mjs',
  forbidOnly: true,
  retries: 0,
  // One sandbox holds one seeded state at a time.
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  outputDir: `${output}/test-results`,
  reporter: [['list'], ...(process.env.CI ? [['github']] : [])],
  use: {
    browserName: 'chromium',
    headless: true,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
    contextOptions: { reducedMotion: 'reduce' },
    storageState: `${output}/admin-state.json`,
    // Partial raster redraws only the regions a repaint invalidates, so the
    // same page can differ in a few pixels from one load to the next.
    // Parallax compares without tolerance: draw whole tiles.
    launchOptions: { args: ['--disable-partial-raster'] },
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
  projects: VIEWPORTS.map(({ name, width, height }) => ({
    name,
    use: { viewport: { width, height } },
  })),
});
