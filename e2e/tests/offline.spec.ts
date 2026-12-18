// Offline (PWA): every offline stacking, reload, retry, conflict, undo, timer
// and backend-persistence regression we've fixed. The outbox is a FIFO queue in
// IndexedDB `prime`/`outbox`; these specs drive it through the real UI while
// toggling the browser's network, then reconcile against the seeded server.
import {
  apiGet,
  apiPost,
  calendarGrid,
  expect,
  listTasks,
  test,
  type Json,
} from '../fixtures/base.ts';
import { FROZEN_NOW, SEEDED_URL } from '../paths.ts';

/** Read the `outbox` store of the app's IndexedDB database `prime`. */
async function readOutbox(page: import('@playwright/test').Page): Promise<Json[]> {
  // Runs inside the browser (IndexedDB globals are absent from Node's lib).
  return page.evaluate(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const idb = (globalThis as { indexedDB?: any }).indexedDB;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db: any = await new Promise((resolve, reject) => {
      const req = idb.open('prime', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('outbox', 'readonly');
      const req = tx.objectStore('outbox').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  });
}

/** Open the quick-add modal, type the parse string and submit it. */
async function quickAdd(page: import('@playwright/test').Page, input: string): Promise<void> {
  await page.getByRole('button', { name: /Add task, event/ }).click();
  const modal = page.locator('.qa-modal');
  await modal.locator('input.qa-input').fill(input);
  await modal.locator('button:has-text("Add")').click();
  await expect(modal).toBeHidden();
}

test('completes a task offline and syncs after reconnect', async ({ page, request }) => {
  test.setTimeout(60_000);
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });

  // Create a dedicated task while online (top-bar quick add, no date -> backlog).
  await page.getByRole('button', { name: /Add task, event/ }).click();
  const modal = page.locator('.qa-modal');
  await modal.locator('input.qa-input').fill('Offline errand');
  await modal.locator('button:has-text("Add")').click();
  await expect(modal).toBeHidden();
  // The create goes through the outbox; poll for the server state.
  await expect
    .poll(async () => (await listTasks(request)).find((t) => t.title === 'Offline errand'), {
      timeout: 10_000,
    })
    .toBeTruthy();
  const task = (await listTasks(request)).find((t) => t.title === 'Offline errand');
  expect(task).toBeTruthy();

  // Open the task (drawer + task detail cached), then open its completion
  // entry while still online — no fetches needed once offline.
  const row = page.locator('.side-row[role="button"]', { hasText: 'Offline errand' }).first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.locator('.dr-header').first()).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('c');
  const popover = page.locator('[data-testid="completion-body"]');
  await expect(popover).toBeVisible({ timeout: 10_000 });

  await page.context().setOffline(true);
  await popover.locator('.cp-textarea--focus').fill('done offline');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);

  // Server has NOT seen it yet (outbox pending, request path unaffected by the
  // browser's offline toggle).
  const sync = (await listTasks(request)).find((t) => t.id === task.id);
  expect(sync?.status).not.toBe('done');

  await page.context().setOffline(false);
  // Reconnecting wakes the outbox sender; the queued completion flushes on its
  // own (no nudge needed).

  // Outbox flushes the whole FIFO queue; poll until the server reflects it.
  await expect
    .poll(async () => (await listTasks(request)).find((t) => t.id === task.id)?.status, {
      timeout: 20_000,
    })
    .toBe('done');
  const synced = (await listTasks(request)).find((t) => t.id === task.id);
  expect(synced?.notesMd).toContain('done offline');
});

test('stacks create, drawer edit, and completion on a new task while offline', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });

  await page.context().setOffline(true);
  await expect(page.locator('.banner--warning').first()).toBeVisible();

  // Create a backlog task entirely offline via the quick add.
  await quickAdd(page, 'Offline stack create-edit-done');

  // Open it from the sidebar while still offline; the cached detail shows the
  // freshly created title.
  const row = page
    .locator('.side-row[role="button"]', { hasText: 'Offline stack create-edit-done' })
    .first();
  await expect(row).toBeVisible();
  await row.click();
  const titleInput = page.locator('input.dr-title');
  await expect(titleInput).toBeVisible({ timeout: 10_000 });
  await expect(titleInput).toHaveValue('Offline stack create-edit-done');

  // Edit the title; wait out the 700ms autosave debounce so the PATCH queues.
  await titleInput.fill('Offline stack create-edit-done EDITED');
  await page.waitForTimeout(800);

  // Complete via the header checkbox (opens the completion popover).
  await page.locator('.dr-header input[type="checkbox"]').click();
  const popover = page.locator('[data-testid="completion-body"]');
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.locator('.cp-textarea--focus').fill('stacked note');
  await page.keyboard.press('Enter');

  // The drawer title survives (it must NOT corrupt `['task', id]` into a skeleton).
  await expect(titleInput).toBeVisible({ timeout: 10_000 });
  await expect(titleInput).toHaveValue('Offline stack create-edit-done EDITED');

  // FIFO outbox: create, then the edited-title PATCH, then the completion.
  const items = (await readOutbox(page)) as Array<{ method: string; path: string }>;
  expect(items.map((i) => `${i.method} ${i.path}`)).toEqual([
    'POST /tasks',
    'PATCH /tasks/:id',
    'POST /tasks/:id/complete',
  ]);

  await page.context().setOffline(false);
  await expect
    .poll(
      async () =>
        (await listTasks(request)).find((t) => t.title === 'Offline stack create-edit-done EDITED'),
      {
        timeout: 20_000,
      },
    )
    .toMatchObject({ status: 'done', notesMd: 'stacked note' });
});

test('survives a full offline page reload with pending outbox items and syncs on reconnect', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });

  // Ensure the service worker controls the page before going offline.
  await page.waitForFunction(
    () =>
      (
        navigator as unknown as { serviceWorker: { ready: Promise<unknown> } }
      ).serviceWorker.ready.then(() => true),
    undefined,
    { timeout: 10_000 },
  );
  if (
    !(await page.evaluate(
      () =>
        !!(navigator as unknown as { serviceWorker: { controller: unknown } }).serviceWorker
          .controller,
    ))
  ) {
    await page.reload();
    await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });
  }

  await page.context().setOffline(true);

  // A backlog task plus a scheduled task, both created offline (queued).
  await quickAdd(page, 'Offline reload backlog');
  await quickAdd(page, 'Offline reload scheduled 2026-12-16 11:00 1h');

  // The scheduled task lands on the calendar block, not in the backlog sidebar.
  await expect(
    page.locator('button.blk', { hasText: 'Offline reload scheduled' }).first(),
  ).toBeVisible();
  await expect(
    page.locator('.side-row[role="button"]', { hasText: 'Offline reload scheduled' }),
  ).toHaveCount(0);

  // Reload while still offline — the SW + persisted cache restore the UI.
  await page.waitForTimeout(300);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });

  await expect(
    page.locator('.side-row[role="button"]', { hasText: 'Offline reload backlog' }).first(),
  ).toBeVisible();
  await expect(
    page.locator('button.blk', { hasText: 'Offline reload scheduled' }).first(),
  ).toBeVisible();
  await expect(page.locator('.banner--warning').first()).toContainText('2 changes pending');

  await page.context().setOffline(false);
  await expect
    .poll(
      async () => {
        const all = await listTasks(request);
        return {
          backlog: all.find((t) => t.title === 'Offline reload backlog')?.status,
          scheduled: all.find((t) => t.title === 'Offline reload scheduled')?.status,
          pending: (await readOutbox(page)).length,
        };
      },
      { timeout: 30_000 },
    )
    .toMatchObject({ backlog: 'unscheduled', scheduled: 'scheduled', pending: 0 });
});

test('automatically retries after a transient network outage while navigator.onLine is true', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });

  let fail = true;
  await page.route('**/api/v1/tasks', (route) => {
    if (fail && route.request().method() === 'POST') return route.abort('failed');
    return route.continue();
  });

  await quickAdd(page, 'Transient retry task');

  // The queued POST is aborted by the route; the sender records an attempt and
  // schedules its own backoff retry (no `online` event is fired).
  await expect
    .poll(
      async () => {
        const items = (await readOutbox(page)) as Array<{ method: string; attempts: number }>;
        return items.find((i) => i.method === 'POST')?.attempts;
      },
      { timeout: 10_000 },
    )
    .toBeGreaterThanOrEqual(1);

  // Stop failing WITHOUT firing any online event or switching tabs.
  fail = false;

  await expect
    .poll(
      async () => {
        const persisted = (await listTasks(request)).some(
          (t) => t.title === 'Transient retry task',
        );
        return persisted && (await readOutbox(page)).length === 0;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
});

test('handles 404, 409, and LWW conflict in a stacked outbox without blocking follow-up writes', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const spaces = (await apiGet(request, '/api/v1/spaces')) as Array<{ id: string }>;
  const first = spaces[0];
  if (!first) throw new Error('no seeded space');
  const spaceId = first.id;

  const mk = (title: string) =>
    apiPost(request, '/api/v1/tasks', { id: crypto.randomUUID(), spaceId, title });
  const lwwRes = await mk('LWW offline task');
  const deletedRes = await mk('Deleted 404 task');
  const conflictRes = await mk('Conflict 409 task');
  expect([lwwRes.status, deletedRes.status, conflictRes.status]).toEqual([200, 200, 200]);
  const lwwId = (lwwRes.body as { id: string }).id;
  const deletedId = (deletedRes.body as { id: string }).id;
  const conflictId = (conflictRes.body as { id: string }).id;

  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });

  await page.context().setOffline(true);

  // Edit + Escape each task (opening an uncached task offline is part of the test;
  // Escape exercises the autosave unmount flush).
  const openAndEdit = async (title: string, edited: string) => {
    const row = page.locator('.side-row[role="button"]', { hasText: title }).first();
    await expect(row).toBeVisible();
    await row.click();
    const input = page.locator('input.dr-title');
    await expect(input).toBeVisible({ timeout: 10_000 });
    await input.fill(edited);
    await page.keyboard.press('Escape');
  };

  await openAndEdit('LWW offline task', 'LWW offline task edited');
  await openAndEdit('Deleted 404 task', 'Deleted 404 task edited');

  // Complete the 409 task via the header checkbox (no note), then close.
  const conflictRow = page
    .locator('.side-row[role="button"]', { hasText: 'Conflict 409 task' })
    .first();
  await expect(conflictRow).toBeVisible();
  await conflictRow.click();
  await expect(page.locator('input.dr-title')).toBeVisible({ timeout: 10_000 });
  await page.locator('.dr-header input[type="checkbox"]').click();
  const popover = page.locator('[data-testid="completion-body"]');
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.locator('.cp-textarea--focus').click();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');

  // A follow-up create rides behind the three conflicting writes.
  await quickAdd(page, 'Follow-up after conflicts');

  // Meanwhile mutate the server directly (last-write-wins, delete, complete).
  const web = { 'X-Prime-Client': 'web' };
  const now = Date.parse(FROZEN_NOW);
  await request.patch(`${SEEDED_URL}/api/v1/tasks/${lwwId}`, {
    headers: web,
    data: { title: 'server-side title' },
  });
  await request.delete(`${SEEDED_URL}/api/v1/tasks/${deletedId}`, { headers: web });
  await request.post(`${SEEDED_URL}/api/v1/tasks/${conflictId}/complete`, {
    headers: web,
    data: { finishedAt: now, startedAt: now - 30 * 60_000 },
  });

  await page.context().setOffline(false);
  await expect
    .poll(
      async () => {
        const all = await listTasks(request);
        return {
          empty: (await readOutbox(page)).length === 0,
          lww: all.some((t) => t.title === 'LWW offline task edited'),
          followup: all.some((t) => t.title === 'Follow-up after conflicts'),
        };
      },
      { timeout: 30_000 },
    )
    .toMatchObject({ empty: true, lww: true, followup: true });
});

test('stacks offline event delete + undo and offline timer start + stop, plus verifies reopen & time entry startAt edit', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const spaces = (await apiGet(request, '/api/v1/spaces')) as Array<{ id: string }>;
  const first = spaces[0];
  if (!first) throw new Error('no seeded space');
  const spaceId = first.id;

  const eventRes = await apiPost(request, '/api/v1/events', {
    id: crypto.randomUUID(),
    spaceId,
    title: 'Offline undo event',
    startAt: Date.parse('2026-12-16T09:00:00.000Z'),
    endAt: Date.parse('2026-12-16T10:00:00.000Z'),
  });
  // Schedule it on Friday 2026-12-18 (an open day) so starting the timer doesn't
  // auto-place it at now on the busy Wednesday and collapse into the overflow pill.
  const taskRes = await apiPost(request, '/api/v1/tasks', {
    id: crypto.randomUUID(),
    spaceId,
    title: 'Offline timer and log task',
    startAt: Date.parse('2026-12-18T11:00:00.000Z'),
    endAt: Date.parse('2026-12-18T12:00:00.000Z'),
  });
  expect([eventRes.status, taskRes.status]).toEqual([200, 200]);
  const eventId = (eventRes.body as { id: string }).id;
  const taskId = (taskRes.body as { id: string }).id;

  await page.goto('/calendar?view=week&date=2026-12-14');
  await expect(calendarGrid(page).first()).toBeVisible({ timeout: 10_000 });

  await page.context().setOffline(true);

  // Delete the event offline, then Undo it (queues a restore) — all offline.
  await page.locator('button.blk', { hasText: 'Offline undo event' }).first().click();
  await expect(page.locator('.dr-header').first()).toBeVisible({ timeout: 10_000 });
  await page.locator('.dr-header').getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const toast = page.locator('.toast', { hasText: 'Event deleted' });
  await expect(toast).toBeVisible({ timeout: 10_000 });
  await toast.getByRole('button', { name: 'Undo' }).click();

  // Start the timer offline (chip appears optimistically), then stop it. The task
  // is already scheduled (Friday), so it's a calendar `button.blk`, not a `.side-row`.
  const taskBlockOffline = page
    .locator('button.blk', { hasText: 'Offline timer and log task' })
    .first();
  await expect(taskBlockOffline).toBeVisible();
  await taskBlockOffline.click();
  await expect(page.locator('input.dr-title')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Start timer' }).click();
  await expect(page.locator('.tm-chip')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await page.locator('.timer-chip__stop').click();
  await expect(page.locator('.tm-chip')).toBeHidden({ timeout: 10_000 });

  await page.context().setOffline(false);

  // The undo restored the event; the timer round-trip closed exactly one entry.
  await expect.poll(async () => (await readOutbox(page)).length, { timeout: 30_000 }).toBe(0);
  await expect
    .poll(
      async () => {
        const ev = await apiGet(request, `/api/v1/events/${eventId}`).catch(() => null);
        const detail = (await apiGet(request, `/api/v1/tasks/${taskId}`)) as {
          timeEntries: Array<{ endAt: number | null }>;
        };
        const closed = detail.timeEntries.filter((e) => e.endAt != null);
        return Boolean(ev) && closed.length === 1;
      },
      { timeout: 30_000 },
    )
    .toBe(true);

  // Still online: complete via the header checkbox, then reopen to hide the card.
  // The timer auto-placed the task on the calendar, so it's now a `button.blk`,
  // no longer an unscheduled `.side-row`.
  const taskBlock = page.locator('button.blk', { hasText: 'Offline timer and log task' }).first();
  await expect(taskBlock).toBeVisible();
  await taskBlock.click();
  await expect(page.locator('input.dr-title')).toBeVisible({ timeout: 10_000 });
  await page.locator('.dr-header input[type="checkbox"]').click();
  const popover = page.locator('[data-testid="completion-body"]');
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.locator('.cp-textarea--focus').click();
  await page.keyboard.press('Enter');
  await expect(page.locator('.dr-comp')).toBeVisible({ timeout: 10_000 });
  await page.locator('.dr-header input[type="checkbox"]').click();
  await expect(page.locator('.dr-comp')).toBeHidden({ timeout: 10_000 });

  // Time log: add a manual entry, then edit its start to 08:30.
  await page.getByRole('tab', { name: 'Time log' }).click();
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.locator('.dr-tl__row .dr-inline').getByRole('button', { name: 'Apply' }).click();
  const entry = page.locator('.dr-tl__row button.btn--ghost', { hasText: '09:00' }).first();
  await expect(entry).toBeVisible({ timeout: 10_000 });
  await entry.click();
  const editor = page.locator('.dr-tl__row .dr-inline').first();
  await editor.locator('input.ti-input').first().fill('08:30');
  await editor.getByRole('button', { name: 'Apply' }).click();

  // Wait for the time-entry PATCH to flush through the outbox.
  await expect.poll(async () => (await readOutbox(page)).length, { timeout: 10_000 }).toBe(0);

  // Reload — `?item=task:<id>` stays in the URL, so the drawer reopens
  // automatically (the Friday block underneath it would be covered by the drawer).
  await page.reload();
  await expect(page.locator('input.dr-title')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('tab', { name: 'Time log' }).click();
  await expect(page.locator('.dr-tl')).toContainText('08:30');
});
