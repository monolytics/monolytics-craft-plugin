// Logs the sandbox's administrator in once through the control panel's
// login form and saves the session as the storageState every screen opens
// with.
import { chromium } from '@playwright/test';

import { ADMIN, SITE_URL } from './site.mjs';

export default async function logIn(config) {
  const { storageState } = config.projects[0].use;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`${SITE_URL}/admin/login`);
    // The login page holds a second, hidden form of the same fields.
    const visible = (locator) => locator.filter({ visible: true });
    await visible(page.getByLabel('Username or email')).fill(ADMIN.username);
    await visible(page.getByLabel('Password', { exact: true })).fill(
      ADMIN.password,
    );
    await visible(page.getByRole('button', { name: 'Sign in' })).click();
    await page.waitForURL(`${SITE_URL}/admin/dashboard`);
    await page.context().storageState({ path: storageState });
  } finally {
    await browser.close();
  }
}
