// Routine occurrence edit scopes: "This occurrence" reschedules just that
// occurrence; "This and following" also moves the later occurrences.
import { expect, test } from '../fixtures/base.ts';

async function openScopeEdit(page: import('@playwright/test').Page, scopeLabel: string): Promise<void> {
  // Open the Wed 16:00 Math practice occurrence drawer.
  const block = page.locator('button.blk', { hasText: 'Math practice Wed' }).first();
  await block.click();
  const change = page.getByRole('button', { name: /Change/i }).first();
  await expect(change).toBeVisible({ timeout: 10_000 });
  await change.click();

  // Set the range to 15:00-16:00 (start + end inputs) and apply.
  const edit = page.locator('.dr-schedule-edit');
  await expect(edit).toBeVisible();
  const times = edit.locator('input.input--time');
  await times.nth(0).fill('15:00');
  await times.nth(0).press('Enter');
  await times.nth(1).fill('16:00');
  await times.nth(1).press('Enter');
  await edit.getByRole('button', { name: /Apply/ }).click();

  // Scope dialog -> the target scope -> Apply.
  const scope = page.locator('.dr-scope').first();
  await expect(scope).toBeVisible({ timeout: 10_000 });
  await scope.locator('.dr-scope__opt', { hasText: new RegExp(scopeLabel) }).first().click();
  await page.getByRole('button', { name: /Apply/ }).last().click();
}

test('edits a routine occurrence with scope "This occurrence"', async ({ page, request }) => {
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(page.locator('[role="grid"]').first()).toBeVisible({ timeout: 10_000 });

  await openScopeEdit(page, 'This occurrence');

  // That occurrence moved from 16:00 to 15:00 (detached, single row).
  await expect
    .poll(async () => {
      const cal = (await (await request.get('http://localhost:8090/api/v1/calendar?from=2026-12-16&to=2026-12-17')).json()) as {
        tasks: Array<{ title: string; startAt: number; status: string; detached: boolean }>;
      };
      return cal.tasks.find((t) => t.title === 'Math practice Wed' && t.startAt === Date.parse('2026-12-16T14:00:00.000Z'))?.status;
    }, { timeout: 10_000 })
    .toBeTruthy();
  const cal = (await (await request.get('http://localhost:8090/api/v1/calendar?from=2026-12-16&to=2026-12-17')).json()) as {
    tasks: Array<{ title: string; startAt: number; endAt: number; detached: boolean }>;
  };
  const moved = cal.tasks.find((t) => t.title === 'Math practice Wed' && t.startAt === Date.parse('2026-12-16T14:00:00.000Z'));
  expect(moved).toBeTruthy();
  expect(moved?.endAt).toBe(Date.parse('2026-12-16T15:00:00.000Z'));
  // The 22:00 occurrence is untouched.
  expect(cal.tasks.some((t) => t.title === 'Math practice Wed' && t.startAt === Date.parse('2026-12-16T21:00:00.000Z'))).toBeTruthy();
});

test('edits a routine occurrence with scope "This and following"', async ({ page, request }) => {
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(page.locator('[role="grid"]').first()).toBeVisible({ timeout: 10_000 });

  await openScopeEdit(page, 'This and following');

  // Next week's occurrence follows the new 15:00–16:00 slot.
  await expect
    .poll(async () => {
      const cal = (await (await request.get('http://localhost:8090/api/v1/calendar?from=2026-12-23&to=2026-12-24')).json()) as {
        tasks: Array<{ title: string; startAt: number; endAt: number }>;
      };
      return cal.tasks
        .filter((t) => t.title.startsWith('Math practice'))
        .map((t) => [t.startAt, t.endAt]);
    }, { timeout: 10_000 })
    .toContainEqual([Date.parse('2026-12-23T14:00:00.000Z'), Date.parse('2026-12-23T15:00:00.000Z')]);
});
