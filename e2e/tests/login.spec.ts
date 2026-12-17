// Login flow on the seeded instance: sign in -> calendar week view with data.
// Runs unauth'd (clears the shared session state) so the sign-in form shows.
import { calendarGrid, expect } from '../fixtures/base.ts';
import { test } from '../fixtures/base.ts';

test.describe('login', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('signs in with the sample account and sees the week', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await page.fill('#s02-email', 'maya@example.com');
    await page.fill('#s02-pass', 'prime-sample-pass');
    await page.click('.au-submit');

    await page.waitForURL('**/calendar**');
    const grid = calendarGrid(page).first();
    await expect(grid).toBeVisible({ timeout: 10_000 });
    // Sample week data renders: an in-progress task block.
    await expect(page.locator('button.blk', { hasText: 'Revise thermodynamics formulas' }).first()).toBeVisible();
    // Sidebar backlog tab is populated.
    await expect(page.getByRole('tab', { name: /Unscheduled/ })).toBeVisible();
  });
});