// Command palette: commands from app/commands.ts + item search + space
// toggles. Fuzzy filter across sections; ↑/↓ + Enter, Esc closes (keymap).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { patchSpace, search, type SearchResult } from '@prime/contracts';
import { getCommands, useRegistryVersion } from '../../app/commands.ts';
import { router } from '../../app/router.tsx';
import { queryClient } from '../../app/queryClient.ts';
import { api } from '../../api/client.ts';
import { useSpaces } from '../../hooks/useQueries.ts';
import { useUi } from '../../state/ui.ts';
import { usePalette } from '../../state/palette.ts';
import { Icon, Kbd, type IconName } from '../../ui/index.ts';
import { useQuickAdd } from '../quickadd/store.ts';
import { fuzzyScore } from './fuzzy.ts';
import { getCommand } from '../../app/commands.ts';
import { commandLabel, formatShortcut } from '../../lib/shortcut.ts';

interface Row {
  id: string;
  icon: IconName;
  label: string;
  hint?: string;
  group: string;
  onSelect: () => void;
}

const NAV_STATIC: Array<{ icon: IconName; labelKey: string; to: string }> = [
  { icon: 'bar-chart', labelKey: 'nav.reports', to: '/reports' },
  { icon: 'settings', labelKey: 'nav.settings', to: '/settings/profile' },
];

export function CommandPalette() {
  const { t } = useTranslation('palette');
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPaletteOpen);
  const pushRecent = usePalette((s) => s.pushRecent);
  const openWith = useQuickAdd((s) => s.openWith);

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: spaces } = useSpaces();

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query), 150);
    return () => clearTimeout(id);
  }, [query]);

  const searchQuery = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api(search, { query: { q: debounced } }).then((r) => r.data),
    enabled: debounced.trim().length >= 2,
    placeholderData: (prev) => prev,
  });
  const results = useMemo(() => {
    const data = searchQuery.data as SearchResult | undefined;
    return {
      tasks: Array.isArray(data?.tasks) ? data.tasks: [],
      events: Array.isArray(data?.events) ? data.events: [],
      routines: Array.isArray(data?.routines) ? data.routines: [],
    };
  }, [searchQuery.data]);

  // Recompute when a lazy feature chunk registers more commands.
  const registryVersion = useRegistryVersion((s) => s.version);
  const commands = useMemo(() => {
    void registryVersion;
    return getCommands();
  }, [registryVersion]);

  // rows grouped by section, built in render order; index for keyboard nav.
  const { rows, sections } = useMemo(
    () =>
      buildRows({
        query,
        commands,
        results,
        spaces,
        t: t as unknown as (key: string, opts?: Record<string, unknown>) => string,
        openWith,
      }),
    [query, commands, results, spaces, t, openWith],
  );

  if (!open) return null;

  const allRows = rows;
  const activeRow = allRows[active];

  const close = () => setOpen(false);

  const runActive = () => {
    if (activeRow) {
      activeRow.onSelect();
      pushRecent(activeRow.id);
      close();
      return;
    }
    // No match + Enter creates a task with the query as title .
    if (query.trim()) {
      openWith(query.trim());
      close();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, Math.max(0, allRows.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runActive();
    }
  };

  const hasRows = allRows.length > 0;
  const showEmpty = query.trim().length > 0 && !hasRows && debounced === query;

  return (
    <div className="scrim pl-scrim" role="presentation" /* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */ onMouseDown={close}>
      <div className="pl-modal" role="dialog" aria-modal="true" aria-label={t('title')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="pl-input">
          <Icon name="search" />
          <input
            ref={inputRef}
            value={query}
            placeholder={t('placeholder')}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          <Kbd>{t('ctrlK')}</Kbd>
        </div>

        {showEmpty ? (
          <div className="pl-empty">
            <span className="empty__icon">
              <Icon name="search" />
            </span>
            <p className="empty__title">{t('noResults', { query })}</p>
            <p className="empty__hint">{t('noResultsHint')}</p>
            <div className="empty__action">
              <button className="btn btn--primary btn--sm" onClick={runActive}>
                {t('createTask', { query })} <Kbd>{t('enter')}</Kbd>
              </button>
            </div>
          </div>
        ): (
          <div className="pl-body">
            {sections.map((sec, si) => (
              <div key={sec.title}>
                <div className="pl-sec">{sec.title}</div>
                {sec.rows.map((row, ri) => {
                  const index = ri + sections.slice(0, si).reduce((n, s) => n + s.rows.length, 0);
                  return (
                    <button
                      key={row.id}
                      type="button"
                      className={['pl-row', index === active && 'is-active'].filter(Boolean).join(' ')}
                      onClick={() => {
                        pushRecent(row.id);
                        row.onSelect();
                        close();
                      }}
                      onMouseEnter={() => setActive(index)}
                    >
                      <Icon name={row.icon} />
                      <span className="pl-row__label">{row.label}</span>
                      {row.hint && <span className="pl-row__hint">{row.hint}</span>}
                    </button>
                  );
                })}
                {si < sections.length - 1 && <div className="pl-sep" />}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---- row building ----

interface BuildArgs {
  query: string;
  commands: ReturnType<typeof getCommands>;
  results: SearchResult;
  spaces: { id: string; name: string; color: string; visible: boolean; projects: { id: string; name: string }[] }[] | undefined;
  t: (key: string, opts?: Record<string, unknown>) => string;
  openWith: (prefill?: string) => void;
}

function buildRows(args: BuildArgs): { rows: Row[]; sections: Array<{ title: string; rows: Row[] }> } {
  const { query, commands, results, spaces, t, openWith } = args;
  void openWith;
  const q = query.trim().toLowerCase();
  const out = (label: string) => fuzzyScore(q, label) > 0;

  const sections: Array<{ title: string; rows: Row[] }> = [];

  if (!q) {
    // Recent: last palette actions (resolved from the command registry/caches).
    const recentRows = renderRecent(t);
    if (recentRows.length) sections.push({ title: t('sec.recent'), rows: recentRows });

    // Actions: create + edit commands.
    const actionRows = commands
      .filter((c) => c.group === 'create' || c.group === 'edit')
      .map((c) => commandRow(c, t))
      .filter((r): r is Row => r != null);
    if (actionRows.length) sections.push({ title: t('sec.actions'), rows: actionRows });

    const navRows = commands
      .filter((c) => c.group === 'nav' || c.group === 'view')
      .map((c) => commandRow(c, t))
      .filter((r): r is Row => r != null)
      .concat(
        NAV_STATIC.map((n) => ({
          id: n.to,
          icon: n.icon,
          label: t(n.labelKey),
          group: 'nav',
          onSelect: () => router.navigate({ to: n.to }),
        })),
      );
    if (navRows.length) sections.push({ title: t('sec.navigate'), rows: navRows });
  } else {
    const itemRows: Row[] = [];
    for (const task of results.tasks) {
      if (!out(task.title)) continue;
      itemRows.push({
        id: `item:${task.id}`,
        icon: 'check-circle',
        label: task.title,
        hint: task.estimateMin ? t('itemMeta', { dur: `${task.estimateMin}m` }): undefined,
        group: 'items',
        onSelect: () => openItem(task.id),
      });
    }
    if (itemRows.length) sections.push({ title: t('sec.items'), rows: itemRows });

    const actionRows = commands
      .map((c) => commandRow(c, t))
      .filter((r): r is Row => r != null && out(r.label));
    if (actionRows.length) sections.push({ title: t('sec.actions'), rows: actionRows });
  }

  // Spaces always visible (empty query) or filtered by query.
  const spaceRows = (spaces ?? []).filter((sp) => !q || out(sp.name)).map((sp) => rowForSpace(sp, t));
  const projRows = flatProjectRows(spaces ?? [], q);
  const allSpaceRows = [...spaceRows, ...projRows];
  if (allSpaceRows.length) sections.push({ title: t('sec.spaces'), rows: allSpaceRows });

  return { rows: sections.flatMap((s) => s.rows), sections };
}

function renderRecent(t: (key: string, opts?: Record<string, unknown>) => string): Row[] {
  const recent = usePalette.getState().recent;
  const rows: Row[] = [];
  for (const id of recent) {
    if (id.startsWith('item:')) {
      const itemId = id.slice('item:'.length);
      const label = recentItemLabel(itemId);
      if (!label) continue;
      rows.push({
        id,
        icon: 'check-circle',
        label,
        group: 'recent',
        onSelect: () => openItem(itemId),
      });
      continue;
    }
    const cmd = getCommand(id);
    if (!cmd) continue;
    rows.push({
      id,
      icon: iconForCommand(cmd.id),
      label: commandLabel(t, cmd.labelKey),
      group: 'recent',
      onSelect: () => cmd.handler(),
    });
  }
  return rows.slice(0, 5);
}

function recentItemLabel(itemId: string): string | null {
  const task = queryClient
    .getQueryData<import('@prime/contracts').TaskDTO[]>(['tasks', 'unscheduled'])
    ?.find((x) => x.id === itemId);
  return task?.title ?? null;
}

function commandRow(
  cmd: ReturnType<typeof getCommands>[number],
  t: (key: string, opts?: Record<string, unknown>) => string,
): Row | null {
  return {
    id: cmd.id,
    icon: iconForCommand(cmd.id),
    label: commandLabel(t, cmd.labelKey),
    hint: cmd.shortcut != null ? formatShortcut(cmd.shortcut) : undefined,
    group: cmd.group,
    onSelect: () => cmd.handler(),
  };
}

function iconForCommand(id: string): IconName {
  if (id.startsWith('quickadd')) return 'plus';
  if (id.startsWith('timer')) return 'timer';
  if (id.startsWith('edit')) return 'undo';
  if (id.includes('overlay')) return 'coffee';
  if (id.startsWith('nav.calendar') || id.startsWith('nav.today')) return 'calendar';
  if (id.startsWith('view.')) return 'columns';
  return 'zap';
}

function rowForSpace(sp: { id: string; name: string; color: string; visible: boolean }, t: (key: string) => string): Row {
  return {
    id: `space:${sp.id}`,
    icon: sp.visible ? 'eye': 'eye-off',
    label: sp.name,
    hint: sp.visible ? undefined: t('hidden'),
    group: 'spaces',
    onSelect: () => toggleSpace(sp.id, !sp.visible),
  };
}

function flatProjectRows(
  spaces: { id: string; name: string; color: string; visible: boolean; projects: { id: string; name: string }[] }[],
  q: string,
): Row[] {
  const out: Row[] = [];
  for (const sp of spaces) {
    for (const p of sp.projects) {
      const label = `${sp.name} / ${p.name}`;
      if (q && fuzzyScore(q, label) === 0) continue;
      out.push({
        id: `project:${p.id}`,
        icon: 'briefcase',
        label,
        group: 'spaces',
        onSelect: () => router.navigate({ to: '/calendar' }),
      });
    }
  }
  return out;
}

function toggleSpace(id: string, visible: boolean): void {
  void api(patchSpace, { params: { id }, body: { visible } }).then(() => {
    queryClient.invalidateQueries({ queryKey: ['spaces'] });
  });
}

function openItem(id: string): void {
  router.navigate({ to: '/calendar', search: { item: `task:${id}` } });
}
