// Skipping a task: skip mode in the completion popover with a
// required reason; server stores status + reason.
import { calendarGrid, expect, listTasks, mustFindTask, test } from '../fixtures/base.ts';

test('skips a scheduled task with a reason', async ({ page, request }) => {
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });

  const task = await mustFindTask(request, 'Mock test #4');
  // Select the block, then open the skip entry via the shortcut.
  const block = page.locator('button.blk', { hasText: 'Mock test #4' }).first();
  await block.click();
  await page.keyboard.press('x');

  const popover = page.locator('[data-testid="completion-body"]');
  await expect(popover).toBeVisible({ timeout: 10_000 });

  // The skip task button is disabled until a reason is picked.
  const skipBtn = popover.getByRole('button', { name: /Skip task/ });
  await expect(skipBtn).toBeDisabled();
  await popover.locator('.cp-chip', { hasText: 'Not needed anymore' }).click();
  await expect(skipBtn).toBeEnabled();
  await skipBtn.click();
  await expect(popover).toBeHidden();

  // Skip goes through the outbox; poll for the server state.
  await expect
    .poll(async () => (await listTasks(request)).find((t) => t.id === task.id)?.status, {
      timeout: 10_000,
    })
    .toBe('skipped');
  const after = (await listTasks(request)).find((t) => t.id === task.id);
  expect(after.completion.reflectionReason).toBe('not_needed');
});