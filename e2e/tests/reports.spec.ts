// Weekly report flow: generate for the current week through
// the pre-flight wizard (skip remaining), then the report view renders.
import { expect, test } from '../fixtures/base.ts';

test('generates the current-week report via the pre-flight wizard', async ({ page }) => {
  await page.goto('/reports');
  await expect(page.locator('.rp-report-head')).toBeVisible();

  await page.getByRole('button', { name: /Generate report/ }).first().click();

  // Pre-flight wizard lists the unmarked items of the week.
  const wizard = page.locator('.rp-wiz');
  await expect(wizard.first()).toBeVisible({ timeout: 10_000 }).catch(async () => {
    // The Dialog wrapper may carry the class; fall back to the body marker.
    await expect(page.locator('.rp-progress').first()).toBeVisible({ timeout: 10_000 });
  });
  await expect(page.locator('.rp-wiz-item').first()).toBeVisible({ timeout: 10_000 });

  // Skip all remaining, then generate from the wizard footer.
  await page.getByRole('button', { name: /Skip all remaining/ }).click();
  await page.getByRole('button', { name: /Generate report/ }).last().click();

  // The report view for the current week renders its headline section.
  await page.waitForURL('**/reports/2026-12-14**');
  await expect(page.locator('.rp-page').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.rp-card').first()).toBeVisible();
});