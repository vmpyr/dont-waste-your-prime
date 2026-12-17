// Base test for all E2E specs + API helpers.
// Freezes the client clock to the server's frozen PRIME_TEST_NOW so the SPA's
// "now" (Date.now-driven) matches the server's Clock (the app renders today's
// date, now-line, quick-add "tomorrow", late-prefill etc. from client time).
import { test as base, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { FROZEN_NOW, SEEDED_URL } from '../paths.ts';

export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(new Date(FROZEN_NOW));
    await use(page);
  },
});

export { expect } from '@playwright/test';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

/** GET from the seeded server as maya; asserts 2xx and returns parsed JSON. */
export async function apiGet(request: APIRequestContext, path: string): Promise<unknown> {
  const res = await request.get(`${SEEDED_URL}${path}`);
  expect(res.ok(), `GET ${path} -> ${res.status()}`).toBeTruthy();
  return res.json();
}

/** Find a task by exact title in a wide calendar window (<=62d API cap). */
export async function findTask(
  request: APIRequestContext,
  title: string,
): Promise<Json | undefined> {
  const cal = (await apiGet(
    request,
    '/api/v1/calendar?from=2026-11-20&to=2027-01-15',
  )) as { tasks: Json[] };
  return cal.tasks.find((t) => t.title === title);
}

/** Find a task by title; fails the test if absent. */
export async function mustFindTask(request: APIRequestContext, title: string): Promise<Json> {
  const task = await findTask(request, title);
  expect(task, `task "${title}" exists`).toBeTruthy();
  return task as Json;
}

/** All tasks in a wide window (multiple history rows share one title).
 * Calendar covers scheduled/deadline tasks; the unscheduled view covers backlog. */
export async function listTasks(request: APIRequestContext): Promise<Json[]> {
  const cal = (await apiGet(
    request,
    '/api/v1/calendar?from=2026-11-20&to=2027-01-15',
  )) as { tasks: Json[] };
  const backlog = await apiGet(request, '/api/v1/tasks?view=unscheduled');
  const backlogList: Json[] = Array.isArray(backlog)
    ? backlog
    : ((backlog as { items?: Json[] }).items ?? []);
  return [...cal.tasks, ...backlogList];
}

/** POST to the seeded server as maya with the required web-client header. */
export async function apiPost(
  request: APIRequestContext,
  path: string,
  body: Json,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: Json }> {
  const res = await request.post(`${SEEDED_URL}${path}`, {
    headers: { 'X-Prime-Client': 'web', ...headers },
    data: body,
  });
  return { status: res.status(), body: await res.json() };
}

/** The main calendar grid (week view renders a single role=grid). */
export function calendarGrid(page: Page) {
  return page.locator('[role="grid"]').first();
}

/** A day column by data-date. */
export function dayColumn(page: Page, date: string) {
  return page.locator(`[role="gridcell"][data-date="${date}"]`);
}

/** A calendar block button by title text. */
export function block(page: Page, title: string) {
  return page.locator('button.blk', { hasText: title }).first();
}

/** Bounding box or a loud failure (locators assert visibility first). */
export async function boxOf(locator: Locator): Promise<{
  x: number;
  y: number;
  width: number;
  height: number;
}> {
  const b = await locator.boundingBox();
  if (!b) throw new Error(`no bounding box for ${locator}`);
  return b;
}