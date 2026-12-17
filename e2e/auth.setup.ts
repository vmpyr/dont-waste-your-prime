// Signs in as the sample user and stores the session for the test projects.
import { test as setup, expect } from '@playwright/test';
import { MAYA_EMAIL, MAYA_PASSWORD, MAYA_STATE, SEEDED_URL } from './paths.ts';

setup('sign in as maya', async ({ page }) => {
  await page.goto(`${SEEDED_URL}/login`);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.fill('#s02-email', MAYA_EMAIL);
  await page.fill('#s02-pass', MAYA_PASSWORD);
  await page.click('.au-submit');
  await page.waitForURL(`${SEEDED_URL}/calendar**`);
  await page.context().storageState({ path: MAYA_STATE });
});