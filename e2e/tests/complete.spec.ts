// Completing a task: completion popover with a note, the
// instant-done path with an Undo toast, and verifying the server state.
import { apiGet, calendarGrid, expect, listTasks, mustFindTask, test, type Json } from '../fixtures/base.ts';

/** Find a task by exact title + startAt (history rows share titles). */
async function taskByStart(request: import('@playwright/test').APIRequestContext, title: string, startAt: string): Promise<Json | undefined> {
  const all = await listTasks(request);
  return all.find((t) => t.title === title && t.startAt === Date.parse(startAt));
}

test('completes a missed task with a note via the completion popover', async ({ page, request }) => {
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page)).toBeVisible({ timeout: 10_000 });

  // Deep-link into the completion entry for "Call bank about card".
  const task = await mustFindTask(request, 'Call bank about card');
  await page.goto(
    `/calendar?view=week&date=2026-12-14&item=task:${task.id}&complete=1`,
  );
  const popover = page.locator('[data-testid="completion-body"]');
  await expect(popover).toBeVisible({ timeout: 10_000 });

  // Notes are autofocused — type a note and press Enter to submit.
  await popover.locator('.cp-textarea--focus').fill('Partially resolved; callback booked');
  await page.keyboard.press('Enter');
  await expect(popover).toBeHidden();

  // The completion goes through the outbox; poll for the server state.
  await expect
    .poll(async () => (await mustFindTask(request, 'Call bank about card')).status, {
      timeout: 10_000,
    })
    .toBe('done');
  const after = await mustFindTask(request, 'Call bank about card');
  expect(after.notesMd).toContain('Partially resolved');
  // Missed earlier: default finished time = scheduled end (late prefill).
  expect(after.completion.finishedAt).toBe(after.endAt);
});

test('instant done via the shortcut, then undo restores the task', async ({ page, request }) => {
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page)).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('button.blk').first()).toBeVisible();

  // Select the missed "Morning run" occurrence (Wed 07:15) and instant-done it.
  // Block DOM order is Mon(done), Wed(missed), Fri(scheduled) -> Wed is nth(1).
  const block = page.locator('button.blk', { hasText: 'Morning run' }).nth(1);
  await block.click();
  // Wait for the click to be handled (drawer opens, selection set).
  await expect(page.locator('.dr-header').first()).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(400);
  await page.keyboard.press('Shift+c');

  // Toast with an Undo action confirms the instant completion.
  const toast = page.locator('.toast', { hasText: /Done · Morning run/ });
  await expect(toast).toBeVisible({ timeout: 10_000 });
  // The completion goes through the outbox; poll for the server state.
  await expect
    .poll(async () => (await taskByStart(request, 'Morning run', '2026-12-16T06:15:00.000Z'))?.status, {
      timeout: 10_000,
    })
    .toBe('done');

  // Undo reopens the task to its previous state (scheduled).
  await toast.getByRole('button', { name: /Undo/i }).first().click();
  await expect
    .poll(async () => (await taskByStart(request, 'Morning run', '2026-12-16T06:15:00.000Z'))?.status, {
      timeout: 10_000,
    })
    .toBe('scheduled');
});

test('completing a future-scheduled task never stores a negative duration', async ({ page, request }) => {
  // "Gym — legs" is scheduled Thu 18:00 — after the frozen "now" (Wed 15:12),
  // so completing it early must not invert finishedAt/startedAt.
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page)).toBeVisible({ timeout: 10_000 });
  const task = await mustFindTask(request, 'Gym — legs');
  await page.goto(`/calendar?view=week&date=2026-12-14&item=task:${task.id}&complete=1`);
  const popover = page.locator('[data-testid="completion-body"]');
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.locator('.cp-textarea--focus').fill('done ahead of schedule');
  await page.keyboard.press('Enter');
  await expect(popover).toBeHidden();

  await expect
    .poll(async () => (await mustFindTask(request, 'Gym — legs')).status, {
      timeout: 10_000,
    })
    .toBe('done');
  const after = await mustFindTask(request, 'Gym — legs');
  expect(after.completion.durationMin).toBeGreaterThanOrEqual(0);
  expect(after.completion.startedAt).toBeLessThanOrEqual(after.completion.finishedAt);
  // The calendar response stays valid after the early completion.
  const cal = await apiGet(request, '/api/v1/calendar?from=2026-12-14&to=2026-12-20');
  expect((cal as { tasks: unknown[] }).tasks).toBeTruthy();
});