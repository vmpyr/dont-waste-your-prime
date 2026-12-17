// Visual baseline: the week calendar for 2026-12-16, light + dark themes.
// Baselines are committed under e2e/tests/visual.spec.ts-snapshots/; regenerate
// with `--update-snapshots`.
import { calendarGrid, expect, test } from '../fixtures/base.ts';

test.describe('week view visual baseline', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const theme of ['light', 'dark'] as const) {
    test(`${theme} theme`, async ({ page }) => {
      // Theme is read from localStorage['prime-theme'] by the pre-paint script.
      await page.addInitScript((t) => {
        localStorage.setItem('prime-theme', t);
      }, theme);
      await page.emulateMedia({ reducedMotion: 'reduce' });

      await page.goto('/calendar?view=week&date=2026-12-16');
      const grid = calendarGrid(page).first();
      await expect(grid).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('button.blk').first()).toBeVisible();
      await page.waitForLoadState('networkidle');

      await expect(page).toHaveScreenshot(`calendar-week-${theme}.png`, {
        maxDiffPixelRatio: 0.002,
        animations: 'disabled',
      });
    });
  }
});