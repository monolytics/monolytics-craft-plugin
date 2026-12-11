// Written by `parallax init playwright` (CLI 0.10.0) and turned into plain
// JavaScript, since this repository has no TypeScript build. Review and
// change it like any test code; compare it with a newer
// `parallax init playwright` when the CLI version changes.
//
// Saves a screenshot and appends its line to the manifest that
// `parallax upload` reads. It never calls the network.
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const PARALLAX_OUT = process.env.PARALLAX_OUT ?? 'parallax-out';

/**
 * @typedef {object} CaptureOptions
 * @property {'light' | 'dark'} [theme] A capture condition.
 * @property {number} [scale] A capture condition.
 * @property {string} [locale] A capture condition.
 * @property {string} [platform] A capture condition.
 * @property {Record<string, string>} [extra] A capture condition.
 * @property {string[]} [path] Presentation only, never identity.
 * @property {number} [order] Presentation only, never identity.
 * @property {string} [caption] Presentation only, never identity.
 * @property {string} [description] Presentation only, never identity.
 * @property {object} [screenshot] Playwright screenshot options, without
 *   `path` and `type`.
 */

function pageOf(target) {
  return 'page' in target && typeof target.page === 'function'
    ? target.page()
    : target;
}

/** The viewport, a browser other than Chromium and the given conditions. */
function captureConditions(page, options) {
  const viewport = page.viewportSize();
  if (!viewport) {
    throw new Error(
      'Parallax needs a fixed viewport; set `viewport` in the Playwright config.',
    );
  }
  const browser = page.context().browser()?.browserType().name();
  const conditions = { viewport };
  if (browser && browser !== 'chromium') conditions.browser = browser;
  for (const field of ['theme', 'scale', 'locale', 'platform', 'extra']) {
    if (options[field] !== undefined) conditions[field] = options[field];
  }
  return conditions;
}

/**
 * Saves `target` as the screenshot `id`. The id is 1-200 characters from
 * [A-Za-z0-9._/-] and stays stable while the screen it shows is the same.
 *
 * @param {import('@playwright/test').Page | import('@playwright/test').Locator} target
 * @param {string} id
 * @param {CaptureOptions} [options]
 * @returns {Promise<string>} The saved PNG's path.
 */
export async function capture(target, id, options = {}) {
  const conditions = captureConditions(pageOf(target), options);
  const name = createHash('sha256')
    .update(JSON.stringify([id, conditions]))
    .digest('hex')
    .slice(0, 16);
  const file = join(
    'png',
    `${id.replace(/[^A-Za-z0-9._-]/g, '_')}-${name}.png`,
  );
  mkdirSync(join(PARALLAX_OUT, 'png'), { recursive: true });
  await target.screenshot({
    animations: 'disabled',
    caret: 'hide',
    ...options.screenshot,
    path: join(PARALLAX_OUT, file),
    type: 'png',
  });
  const line = { id, conditions, file };
  for (const field of ['path', 'order', 'caption', 'description']) {
    if (options[field] !== undefined) line[field] = options[field];
  }
  appendFileSync(
    join(PARALLAX_OUT, 'manifest.jsonl'),
    `${JSON.stringify(line)}\n`,
  );
  return join(PARALLAX_OUT, file);
}
