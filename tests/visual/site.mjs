// Drives the sandbox (tools/local-craft/sandbox.sh) from the browser: keeps
// every request on the sandbox's own origin, sets the plugin's settings
// through its form and opens a page only once it is whole.
import { SETTINGS_PAGE } from './screens.mjs';

export const SITE_URL = process.env.SANDBOX_URL ?? 'http://127.0.0.1:8095';

// A fixed moment for the browser's `Date`, so no script draws today's date.
export const FIXED_TIME = new Date('2026-12-05T09:00:00Z');

/**
 * Aborts every request that leaves the sandbox's origin and returns the list
 * of what it aborted, so a screen that depends on a third party fails.
 */
export async function keepLocal(context, origin = new URL(SITE_URL).origin) {
  const blocked = [];
  await context.route('**/*', async (route) => {
    const url = route.request().url();
    if (new URL(url).origin === origin) {
      await route.fallback();
      return;
    }
    blocked.push(url);
    await route.abort('blockedbyclient');
  });
  return blocked;
}

// The administrator that sandbox.sh installs.
export const ADMIN = { username: 'admin', password: 'Smoke-Sandbox-1!' };

/**
 * Saves the plugin's settings form with `code` and the consent wait as
 * `consent` says.
 */
export async function saveSettings(page, code, consent) {
  await page.goto(`${SITE_URL}${SETTINGS_PAGE}`);
  await page.getByLabel('Domain code').fill(code);
  const wait = page.getByRole('switch', { name: 'Wait for cookie consent' });
  if ((await wait.getAttribute('aria-checked')) !== String(consent)) {
    await wait.click();
  }
  await Promise.all([
    page.waitForURL(`${SITE_URL}${SETTINGS_PAGE}`, { waitUntil: 'load' }),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
}

/**
 * Opens a site page and waits until it is whole: every image decoded and
 * every font the page serves loaded. Returns the HTTP status and what never
 * arrived, so a half-loaded page fails instead of becoming a baseline.
 */
export async function openWhole(page, path, { timeout = 15_000 } = {}) {
  const response = await page.goto(`${SITE_URL}${path}`, {
    waitUntil: 'load',
  });
  return {
    status: response?.status() ?? 0,
    missing: await whole(page, timeout),
  };
}

/** What the loaded page still misses: broken or late images and fonts. */
async function whole(page, timeout = 15_000) {
  return page.evaluate(async (limit) => {
    // A decoded image with decoding="async" can still miss the next frame.
    for (const image of document.images) {
      image.loading = 'eager';
      image.decoding = 'sync';
    }
    const late = (what) =>
      new Promise((done) =>
        setTimeout(() => done(`${what} (not loaded in ${limit} ms)`), limit),
      );
    const images = await Promise.all(
      [...document.images].map((image) => {
        const name =
          image.currentSrc || image.src || image.outerHTML.slice(0, 120);
        return Promise.race([
          image.decode().then(
            () => null,
            () => `${name} (broken)`,
          ),
          late(name),
        ]);
      }),
    );
    await Promise.race([document.fonts.ready, late('fonts')]);
    // Only the fonts the site serves count; a face that names a local system
    // font is the image's business.
    const unquote = (family) =>
      family.replace(/["']/gu, '').trim().toLowerCase();
    const served = new Set();
    const readable = (sheet) => {
      try {
        return [...sheet.cssRules];
      } catch {
        return [];
      }
    };
    for (const sheet of document.styleSheets) {
      for (const rule of readable(sheet)) {
        if (
          rule instanceof CSSFontFaceRule &&
          /url\(/u.test(rule.style.getPropertyValue('src'))
        ) {
          served.add(unquote(rule.style.getPropertyValue('font-family')));
        }
      }
    }
    const fonts = [...document.fonts]
      .filter((font) => served.has(unquote(font.family)))
      .filter((font) => font.status === 'error' || font.status === 'loading')
      .map((font) => `font ${font.family} (${font.status})`);
    // The first frame paints what is ready; a screenshot after the second
    // sees it.
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
    return [...images.filter(Boolean), ...fonts];
  }, timeout);
}
