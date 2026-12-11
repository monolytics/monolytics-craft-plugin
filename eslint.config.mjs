import js from '@eslint/js';
import n from 'eslint-plugin-n';

export default [
  { ignores: ['vendor/', 'node_modules/', 'tmp/'] },
  js.configs.recommended,
  n.configs['flat/recommended-module'],
  {
    // The callbacks the visual suite hands to page.evaluate run in the browser.
    files: ['tests/visual/**/*.mjs'],
    languageOptions: {
      globals: {
        CSSFontFaceRule: 'readonly',
        document: 'readonly',
        requestAnimationFrame: 'readonly',
      },
    },
  },
];
