// The plugin screens Parallax reviews, on the sandbox of
// tools/local-craft/sandbox.sh. `id` names the screen and stays stable while
// it means the same; the viewport is a capture condition, not part of the id.
// Captions and descriptions are in the reviewer's language and never affect
// identity.

export const SETTINGS_PAGE = '/admin/settings/plugins/monolytics';

// Names follow `Розділ · Екран · стан · ширина`; the spec adds the width.
const SECTION = 'Monolytics';
const SETTINGS = 'Налаштування';

/**
 * @typedef {object} Screen
 * @property {string} id Parallax screenshot id.
 * @property {string} code Domain code the settings form saves before the
 *   screen opens.
 * @property {boolean} consent Whether the save turns on "Wait for cookie
 *   consent".
 * @property {string} stateLabel The caption's state.
 * @property {string} description
 */

/** @type {Screen[]} */
export const SCREENS = [
  {
    id: 'settings/empty',
    code: '',
    consent: false,
    stateLabel: 'код не задано',
    description: 'Плагін щойно встановлено: коду домену ще немає.',
  },
  {
    id: 'settings/saved',
    code: 'kod-domenu-demo',
    consent: false,
    stateLabel: 'код збережено',
    description: 'Код домену збережено, трекер додається на сторінки сайту.',
  },
  {
    id: 'settings/consent',
    code: 'kod-domenu-demo',
    consent: true,
    stateLabel: 'чекає згоди',
    description:
      'Увімкнено «Wait for cookie consent»: трекер чекає на згоду, а посилання «?» веде на статтю.',
  },
].map((screen) => ({ ...screen, section: SECTION, screen: SETTINGS }));

/** A wide desktop and a narrow phone, as for the other CMS plugins. */
export const VIEWPORTS = [
  { name: 'desktop', width: 1920, height: 1080 },
  { name: 'phone', width: 360, height: 800 },
];

// What a Parallax upload accepts (MAX_WIDTH, MAX_HEIGHT, MAX_PIXELS and
// MAX_PNG_BYTES of the Parallax server). A larger screenshot fails the upload
// after the run exists, so the capture refuses it first.
const PARALLAX_LIMITS = {
  width: 4096,
  height: 16_384,
  pixels: 2 ** 24,
  bytes: 20 * 1024 * 1024,
};

/** Whether a PNG fits PARALLAX_LIMITS, read from its IHDR chunk. */
export function withinParallaxLimits(png, limits = PARALLAX_LIMITS) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  return (
    width <= limits.width &&
    height <= limits.height &&
    width * height <= limits.pixels &&
    png.length <= limits.bytes
  );
}
