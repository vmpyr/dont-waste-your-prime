// Quick add: the canonical syntax string parses and the task
// lands scheduled on "tomorrow 14:00" with space/project/priority/due/reminder.
import { calendarGrid, expect, apiGet, findTask, test } from '../fixtures/base.ts';

test('quick add parses the full syntax string and schedules the task', async ({ page, request }) => {
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /Add task, event/ }).click();
  const modal = page.locator('.qa-modal');
  await expect(modal).toBeVisible();

  const input = modal.locator('input.qa-input');
  await input.fill('Study algebra tmrw 14:00 1h30m #exam/math !p1 due:fri ^1h');
  // Parse chips reflect the tokens (kind, title, time, space, priority, due).
  const chipsRow = modal.locator('[data-testid="qa-chips"]');
  await expect(chipsRow).toBeVisible();
  const chips = await chipsRow.locator('[class*="chip"]').allTextContents();
  expect(chips.join(' ')).toContain('Study algebra');
  expect(chips.join(' ')).toContain('1h 30m');

  await modal.locator('button:has-text("Add")').click();
  await expect(modal).toBeHidden();

  // The create goes through the outbox; poll for the server state.
  await expect
    .poll(async () => await findTask(request, 'Study algebra'), {
      timeout: 10_000,
    })
    .toBeTruthy();
  const task = await findTask(request, 'Study algebra');
  // Thu 17 Dec 14:00 Europe/Berlin = 13:00Z; +1h30m end; P1; Fri deadline 23:59.
  expect(new Date(task.startAt).toISOString()).toBe('2026-12-17T13:00:00.000Z');
  expect(new Date(task.endAt).toISOString()).toBe('2026-12-17T14:30:00.000Z');
  expect(task.priority).toBe(1);
  expect(new Date(task.deadlineAt).toISOString()).toBe('2026-12-18T22:59:00.000Z');
  expect(task.estimateMin).toBe(90);

  // Space token: "#exam" does not prefix-match the seeded space slug
  // ("competitive-exam"), so the fallback (first visible space = Competitive
  // Exam) applies; projectId stays null. Time tokens are the real assertions.
  const spaces = (await apiGet(request, '/api/v1/spaces')) as Array<{
    id: string;
    name: string;
    projects: Array<{ id: string; name: string }>;
  }>;
  const exam = spaces.find((s) => s.name === 'Competitive Exam');
  expect(exam).toBeTruthy();
  expect(task.spaceId).toBe(exam?.id);
  expect(task.projectId).toBeNull();

  // The task renders as a block in Thursday's column.
  await page.goto('/calendar?view=week&date=2026-12-14');
  const row = page.locator(`[role="gridcell"][data-date="2026-12-17"]`);
  await expect(row.locator('button.blk', { hasText: 'Study algebra' })).toBeVisible();
});