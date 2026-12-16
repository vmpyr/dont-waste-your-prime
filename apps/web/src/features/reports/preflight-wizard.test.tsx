// Pre-flight wizard step flow: triage items, progress updates, skip-all
// (POST skip-remaining) and generate commits the resolutions first.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LocalDate } from '@prime/contracts';
import { queryKeys } from '../../api/queryKeys.ts';
import { settings, spaces } from '../../api/fixtures/data.ts';
import { PREFLIGHT_TASKS } from './__fixtures__/report.ts';
import { PreflightWizard } from './PreflightWizard.tsx';

afterEach(cleanup);

import '../../i18n/index.ts';

const WEEK: LocalDate = '2026-12-14';

function okJson<T>(body: T): Response {
  return { ok: true, status: 200, json: async () => body, headers: new Headers() } as unknown as Response;
}

function jsonOf(init: RequestInit | undefined): Record<string, unknown> {
  return typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
}

function rowFor(title: string): HTMLElement {
  const titleEl = screen.getByText(title);
  const row = titleEl.closest('.rp-wiz-item');
  if (!row) throw new Error(`no wizard row for ${title}`);
  return row as HTMLElement;
}

function boot() {
  const fetchMock = vi.fn();
  fetchMock.mockImplementation(async (input: RequestInfo | URL) =>
    String(input).includes('/preflight') ? okJson({ tasks: PREFLIGHT_TASKS }) : okJson({}),
  );
  vi.stubGlobal('fetch', fetchMock);
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 }, mutations: { retry: false } },
  });
  queryClient.setQueryData(['me'], null);
  queryClient.setQueryData(queryKeys.settings(), settings);
  queryClient.setQueryData(queryKeys.spaces(), spaces);
  queryClient.setQueryData(['reports', 'preflight', WEEK], { tasks: PREFLIGHT_TASKS });

  const onGenerated = vi.fn();
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <PreflightWizard weekStart={WEEK} onClose={onClose} onGenerated={onGenerated} />
    </QueryClientProvider>,
  );
  return { fetchMock, onGenerated, onClose, queryClient };
}

describe('PreflightWizard step flow', () => {
  it('lists preflight items and updates progress on Done/Skipped', async () => {
    const user = userEvent.setup();
    boot();

    expect(await screen.findByText('Before we generate: 4 items need a status')).toBeTruthy();
    expect(screen.getByText('0 of 4 resolved')).toBeTruthy();

    // Mark "Call bank about card" as Done.
    await user.click(within(rowFor('Call bank about card')).getByText('Done'));
    expect(screen.getByText('1 of 4 resolved')).toBeTruthy();

    // Mark "Morning run" as Skipped and pick a reason.
    await user.click(within(rowFor('Morning run')).getByText('Skipped'));
    await user.click(within(rowFor('Morning run')).getByText('No time'));
    expect(screen.getByText('2 of 4 resolved')).toBeTruthy();

    // Flexible leftovers render as one grouped row with 2 unplaced occurrences.
    expect(screen.getByText('Physics revision')).toBeTruthy();
    expect(screen.getByText(/2 occurrences unplaced/)).toBeTruthy();
  });

  it('commits done/skip resolutions then generates', async () => {
    const user = userEvent.setup();
    const { fetchMock, onGenerated } = boot();

    await screen.findByText('Before we generate: 4 items need a status');

    await user.click(within(rowFor('Call bank about card')).getByText('Done'));
    await user.click(within(rowFor('Morning run')).getByText('Skipped'));
    await user.click(within(rowFor('Morning run')).getByText('Deprioritized'));
    await user.click(screen.getByText('Generate report'));

    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/tasks/wz-1/complete'))).toBe(true);
    expect(urls.some((u) => u.includes('/tasks/wz-2/skip'))).toBe(true);
    expect(urls.some((u) => u.includes('/reports/2026-12-14/generate'))).toBe(true);

    const skipCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/tasks/wz-2/skip'));
    expect(skipCall).toBeTruthy();
    expect(jsonOf(skipCall?.[1] as RequestInit).reason).toBe('deprioritized');

    await vi.waitFor(() => expect(onGenerated).toHaveBeenCalled());
  });

  it('skip all remaining posts to the endpoint and resolves every row', async () => {
    const user = userEvent.setup();
    const { fetchMock } = boot();

    await screen.findByText('Before we generate: 4 items need a status');
    await user.click(screen.getByText('Skip all remaining'));

    await vi.waitFor(() => {
      const urls = fetchMock.mock.calls.map((c) => String(c[0]));
      expect(urls.some((u) => u.includes('/reports/2026-12-14/skip-remaining'))).toBe(true);
      expect(screen.getByText('4 of 4 resolved')).toBeTruthy();
    });
  });

  it('is closed via the onClose callback from the dialog close button', async () => {
    const user = userEvent.setup();
    const { onClose } = boot();
    await screen.findByText('Before we generate: 4 items need a status');
    await user.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalled();
  });
});