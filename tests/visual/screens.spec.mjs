// Captures the Parallax screenshots of tests/visual/screens.mjs from the
// sandbox. It compares nothing with a baseline: Parallax does. Run it through
// tools/visual/capture.mjs, which owns the pinned container.
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

import { capture } from './parallax.mjs';
import {
  SCREENS,
  SETTINGS_PAGE,
  VIEWPORTS,
  withinParallaxLimits,
} from './screens.mjs';
import { FIXED_TIME, keepLocal, openWhole, saveSettings } from './site.mjs';

const SHOT = { fullPage: true, animations: 'disabled', caret: 'hide' };

SCREENS.forEach((screen, index) => {
  test(screen.id, async ({ page, context }, testInfo) => {
    const viewportIndex = VIEWPORTS.findIndex(
      ({ name }) => name === testInfo.project.name,
    );
    const viewport = VIEWPORTS[viewportIndex];
    await page.clock.setFixedTime(FIXED_TIME);
    const blocked = await keepLocal(context);

    // Each load saves the screen's settings, so nothing an earlier screen
    // saved reaches the next one, and then opens the page again, so the
    // save notice never shows.
    const open = async () => {
      await saveSettings(page, screen.code, screen.consent);
      const { status, missing } = await openWhole(page, SETTINGS_PAGE);
      expect(status, `${SETTINGS_PAGE} answers`).toBe(200);
      expect(missing, `${SETTINGS_PAGE} loaded every image and font`).toEqual(
        [],
      );
      await expect(page.getByLabel('Domain code')).toHaveValue(screen.code);
      await expect(
        page.getByRole('switch', { name: 'Wait for cookie consent' }),
      ).toHaveAttribute('aria-checked', String(screen.consent));
      await expect(
        page.locator('a[href="https://monolytics.app/cookie-consent/"]'),
      ).toHaveCount(1);
    };

    // A fresh context can draw text in a fallback font until its first
    // full-page screenshot, so one throwaway screenshot comes first.
    await open();
    await page.screenshot(SHOT);
    // Two loads of the same screen must give the same bytes: a screen that
    // differs from itself would show a change in every run.
    await open();
    const first = await page.screenshot(SHOT);
    expect(
      withinParallaxLimits(first),
      `${screen.id} at ${viewport.width} fits what Parallax accepts`,
    ).toBe(true);
    await open();
    const file = await capture(page, screen.id, {
      path: [screen.section],
      order: index * VIEWPORTS.length + viewportIndex,
      caption: `${screen.section} · ${screen.screen} · ${screen.stateLabel} · ${viewport.width}`,
      description: `${screen.description} Сторінка ${SETTINGS_PAGE}, ширина ${viewport.width} px.`,
      screenshot: SHOT,
    });
    const second = readFileSync(file);
    if (!second.equals(first)) {
      writeFileSync(testInfo.outputPath('first-load.png'), first);
      writeFileSync(testInfo.outputPath('second-load.png'), second);
    }
    expect(
      second.equals(first),
      `${screen.id} at ${viewport.width} gives the same bytes on a second load`,
    ).toBe(true);
    expect(blocked, 'requests that left the sandbox').toEqual([]);
  });
});
