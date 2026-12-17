// First-run flow (fresh instance): instance setup -> onboarding -> week view.
// Runs against the unseeded second server (fresh data dir, no sample data).
import { calendarGrid, expect } from '../fixtures/base.ts';
import { test } from '../fixtures/base.ts';
import { FRESH_URL } from '../paths.ts';

test.describe('first run', () => {
  test.use({ baseURL: FRESH_URL });

  test('creates the instance, completes onboarding and the calendar responds without a reload', async ({ page }) => {
    await page.goto('/setup');
    await expect(page.getByRole('heading', { name: 'Set up Prime' })).toBeVisible();

    await page.fill('#s01-name', 'Sam Ortiz');
    await page.fill('#s01-email', 'sam@fresh.test');
    await page.fill('#s01-pass', 'prime-fresh-pass-1');
    await page.fill('#s01-confirm', 'prime-fresh-pass-1');
    await page.fill('#s01-code', 'e2e-fresh-setup-code');
    await page.fill('#s01-instance', 'Prime Fresh');
    await page.click('.au-submit');

    // Onboarding (5 skippable steps) appears with the step indicator.
    await expect(page.locator('.ob-page')).toBeVisible();
    await expect(page.getByText('Step 1 of 5')).toBeVisible();
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Finish' }).click();

    // Week view: 7 day columns in the calendar grid.
    await page.waitForURL(`${FRESH_URL}/calendar**`);
    const grid = calendarGrid(page).first();
    await expect(grid).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('gridcell')).toHaveCount(7);
    // The empty-state hint for a first run.
    await expect(page.getByText('Your week is a blank page')).toBeVisible();

    // The shell must be interactive straight after onboarding.
    await page.getByRole('button', { name: 'Month', exact: true }).click();
    await expect(page).toHaveURL(/view=month/);
  });
});