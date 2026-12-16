import { DEFAULT_SETTINGS, newId, type ReminderRule, type UserSettings } from '@prime/contracts';
import type { TestApp } from '../app.ts';
import { repos, systemRepos } from '../../src/repos/index.ts';
import type { ProjectDomain, SpaceDomain } from '../../src/repos/spaces.ts';
import type { TaskDomain, TaskInsert } from '../../src/repos/tasks.ts';
import type { EventDomain, EventInsert } from '../../src/repos/events.ts';

/** Create a user with a password usable via /auth/login, plus settings. */
export async function createUser(
  t: TestApp,
  email: string,
  settingsPatch: Partial<UserSettings> = {},
): Promise<string> {
  const { hashPassword } = await import('../../src/services/auth/authService.ts');
  const user = await systemRepos(t.deps.db).users.insert({
    email,
    name: email.split('@')[0] ?? email,
    passwordHash: await hashPassword('password12345'),
  });
  await repos({ db: t.deps.db, userId: user.id }).settings.update({ ...DEFAULT_SETTINGS, ...settingsPatch });
  return user.id;
}

export async function login(t: TestApp, email: string): Promise<string> {
  const res = await t.app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'password12345' }),
  });
  if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
  const setCookie = res.headers.get('set-cookie');
  const m = setCookie?.match(/prime_session=([^;]+)/);
  if (!m?.[1]) throw new Error('no session cookie');
  return m[1];
}

export async function createSpace(t: TestApp, userId: string, overrides: Partial<SpaceDomain> = {}): Promise<SpaceDomain> {
  return repos({ db: t.deps.db, userId }).spaces.insert({
    kind: 'calendar',
    name: 'Space',
    color: 'indigo',
    icon: 'star',
    ...overrides,
  });
}

export async function createProject(
  t: TestApp,
  userId: string,
  spaceId: string,
  overrides: Partial<ProjectDomain> = {},
): Promise<ProjectDomain> {
  return repos({ db: t.deps.db, userId }).spaces.projects().insert({
    spaceId,
    name: 'Project',
    color: 'blue',
    ...overrides,
  });
}

export async function createTask(
  t: TestApp,
  userId: string,
  spaceId: string,
  overrides: Partial<TaskInsert> = {},
): Promise<TaskDomain> {
  return repos({ db: t.deps.db, userId }).tasks.insert({
    spaceId,
    title: 'Task',
    estimateMin: 30,
    ...overrides,
  });
}

export async function createEvent(
  t: TestApp,
  userId: string,
  spaceId: string,
  overrides: Partial<EventInsert> = {},
): Promise<EventDomain> {
  return repos({ db: t.deps.db, userId }).events.insert({
    spaceId,
    title: 'Event',
    allDay: false,
    floating: false,
    busy: true,
    tz: 'UTC',
    ...overrides,
  });
}

/** A valid ReminderRule with a fresh id. */
export function rule(overrides: Partial<ReminderRule> = {}): ReminderRule {
  return { id: newId(), anchor: 'start', offsetMin: 10, channels: 'all', allowAtNight: false, ...overrides };
}
