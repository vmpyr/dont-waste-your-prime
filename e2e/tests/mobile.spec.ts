// Mobile (Pixel 7): swipe-right on a block opens the completion sheet, and the
// FAB opens the quick-add sheet.
import { boxOf, expect, listTasks, test } from '../fixtures/base.ts';

/** Drag a touch gesture over the given coordinates via CDP. */
async function touchSwipe(
  page: import('@playwright/test').Page,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  steps = 12,
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: fromX, y: fromY }],
  });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: fromX + ((toX - fromX) * i) / steps, y: fromY + ((toY - fromY) * i) / steps }],
    });
    await page.waitForTimeout(20);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('swipe-right on a task block opens the completion sheet and completes it', async ({ page, request }) => {
  await page.goto('/calendar?view=day&date=2026-12-15');
  const block = page.locator('button.blk', { hasText: 'Call bank about card' }).first();
  await expect(block).toBeVisible({ timeout: 10_000 });
  const box = await boxOf(block);

  // Swipe right past the open threshold.
  await touchSwipe(page, box.x + 40, box.y + box.height / 2, box.x + 160, box.y + box.height / 2);

  // The completion sheet opens (mobile). Complete without a note.
  const popover = page.locator('[data-testid="completion-body"]');
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.getByRole('button', { name: /Done/ }).click();

  const done = (await listTasks(request)).find((t) => t.title === 'Call bank about card');
  expect(done?.status).toBe('done');
});

test('quick-add sheet from the FAB creates a backlog task', async ({ page, request }) => {
  await page.goto('/calendar?view=day&date=2026-12-16');
  await page.getByRole('button', { name: /Quick add/ }).click();

  const sheet = page.locator('.sheet__body').first();
  const input = sheet.locator('input.qa-input').first();
  await expect(input).toBeVisible({ timeout: 10_000 });
  await input.fill('Mobile errand');
  await sheet.getByRole('button', { name: /Add/ }).click();

  // The create goes through the outbox; poll for the server state.
  await expect
    .poll(async () => (await listTasks(request)).find((t) => t.title === 'Mobile errand'), {
      timeout: 10_000,
    })
    .toBeTruthy();
  const task = (await listTasks(request)).find((t) => t.title === 'Mobile errand');
  expect(task.status).toBe('unscheduled');
});