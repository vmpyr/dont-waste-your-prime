// Scheduling from the backlog: drag an unscheduled row to a
// grid slot, and place via Suggest. Both are verified against the server.
import { boxOf, calendarGrid, expect, findTask, test } from '../fixtures/base.ts';

test('drags a backlog task from the sidebar to Thu 09:00', async ({ page, request }) => {
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });
  const row = page
    .locator('.side-row[role="button"]', { hasText: 'Physics HW — Ch. 7 problems' })
    .first();
  await expect(row).toBeVisible();
  await row.scrollIntoViewIfNeeded();

  // Drop target: centre of Thu's column at the top of an existing 09:00 block.
  const thu = page.locator('[role="gridcell"][data-date="2026-12-17"]');
  const thuBox = await boxOf(thu);
  const anchor = page.locator('button.blk', { hasText: 'Integration by parts drills' }).first();
  const anchorBox = await boxOf(anchor);
  const src = await boxOf(row);

  await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2);
  await page.mouse.down();
  const targetX = thuBox.x + thuBox.width / 2;
  const targetY = anchorBox.y + 2;
  const startX = src.x + src.width / 2;
  const startY = src.y + src.height / 2;
  const steps = 25;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(
      startX + (targetX - startX) * (i / steps),
      startY + (targetY - startY) * (i / steps),
    );
    await page.waitForTimeout(16);
  }
  await page.mouse.up();

  // The schedule mutation goes through the outbox; poll for the server state.
  await expect
    .poll(async () => (await findTask(request, 'Physics HW — Ch. 7 problems'))?.status, {
      timeout: 10_000,
    })
    .toBe('scheduled');
  const task = await findTask(request, 'Physics HW — Ch. 7 problems');
  // Thu 17 Dec 09:00 Europe/Berlin = 08:00Z, +2h estimate.
  expect(new Date(task.startAt).toISOString()).toBe('2026-12-17T08:00:00.000Z');
  expect(new Date(task.endAt).toISOString()).toBe('2026-12-17T10:00:00.000Z');
});

test('places a backlog task via the Suggest popover', async ({ page, request }) => {
  await page.goto('/calendar?view=week&date=2026-12-14');
  const row = page
    .locator('.side-row[role="button"]', { hasText: 'Renew passport' })
    .first();
  await expect(row).toBeVisible();
  await row.hover();
  const suggestBtn = row.locator('button.side-row__suggest');
  // Pointer-triggered drag arbitration retargets synthetic clicks to the row,
  // so dispatch a direct click on the button.
  await suggestBtn.dispatchEvent('click');

  // Suggest popover: first slot card places the task.
  const popover = page.getByRole('dialog').last();
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.locator('.sg-slot').first().click();
  await expect(popover).toBeHidden();

  // The placement goes through the outbox; poll for the server state.
  await expect
    .poll(async () => (await findTask(request, 'Renew passport'))?.status, {
      timeout: 10_000,
    })
    .toBe('scheduled');
  const task = await findTask(request, 'Renew passport');
  expect(task.startAt).toBeGreaterThan(Date.parse('2026-12-16T14:12:00Z'));
  expect(task.endAt - task.startAt).toBe(30 * 60_000);
});