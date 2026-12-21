// Mobile quick-add: the sheet variant of the desktop QuickAddModal —
// header (Cancel · kind toggle · Add), autofocused input with live token
// highlight, parse chips and the token helper keys bar.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newId, type EventDraft, type RoutineDraft, type SpaceDTO, type TaskDraft, type Weekday } from '@prime/contracts';
import { parseQuickAdd, type QuickAddResult } from '@prime/core/quickadd';
import { toLocal } from '@prime/core/time';
import { useBreakpoint } from '../../hooks/useBreakpoint.ts';
import { useMe, useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { useResolvedLocale } from '../../hooks/useResolvedLocale.ts';
import { colorProps } from '../../lib/color.ts';
import { useUi } from '../../state/ui.ts';
import { Button, Segmented, Sheet } from '../../ui/index.ts';
import { runAction } from '../completion/runAction.ts';
import { openTaskDrawer, openEventDrawer, openRoutineDrawer } from '../drawer/index.ts';
import { createTaskAction, createEventAction, createRoutineAction } from '../quickadd/actions.ts';
import { ParseChips, SpaceAutocomplete, TokenHighlighter, trailingHashToken, useQuickAdd } from '../quickadd/index.ts';
import { slugify } from '../quickadd/slug.ts';

type Kind = 'task' | 'event' | 'routine';

const HELPER_KEYS = ['#', '!', 'due:', '^', '*', '1h'];

export function MobileQuickAdd() {
  const { t } = useTranslation('mobile');
  const breakpoint = useBreakpoint();
  const open = useUi((s) => s.quickAddOpen);
  const setOpen = useUi((s) => s.setQuickAddOpen);
  const prefill = useQuickAdd((s) => s.prefill);
  const clearPrefill = useQuickAdd((s) => s.clearPrefill);
  const { data: meData } = useMe();
  const { data: spaces } = useSpaces();
  const locale = useResolvedLocale(meData?.settings);

  const [input, setInput] = useState('');
  const [override, setOverride] = useState<Kind | null>(null);
  const [prevOpen, setPrevOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Reset + prefill when the sheet opens.
  if (open && !prevOpen) {
    setPrevOpen(true);
    setInput(prefill);
    setOverride(null);
    clearPrefill();
  }
  if (!open && prevOpen) setPrevOpen(false);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const tz = meData?.settings.timezone ?? 'UTC';
  const weekStart: Weekday = locale.weekStart;
  const now = useNow(30_000);
  const today = toLocal(now, tz).date;

  const ctx = useMemo(() => {
    const spaceCtx = (spaces ?? []).map((sp) => ({
      id: sp.id,
      name: sp.name,
      projects: sp.projects.map((p) => ({ id: p.id, name: p.name })),
    }));
    return {
      now,
      tz,
      weekStart,
      spaces: spaceCtx,
      defaults: {
        defaultEstimateMin: meData?.settings.defaultEstimateMin ?? 60,
        defaultPriority: (meData?.settings.defaultPriority ?? 3) as 1 | 2 | 3 | 4,
        lastUsedSpaceId: meData?.settings.lastUsedSpaceId ?? undefined,
      },
    };
  }, [now, spaces, tz, weekStart, meData]);

  const parsed = useMemo<QuickAddResult | null>(() => {
    if (input.trim() === '') return null;
    return parseQuickAdd(input, ctx);
  }, [input, ctx]);

  const kind: Kind | null = !parsed ? null : (override ?? parsed.kind);
  const draft = useMemo(() => {
    if (!parsed || !kind) return null;
    if (kind === parsed.kind) return parsed.draft;
    return minimalDraft(kind, parsed, tz, today);
  }, [parsed, kind, tz, today]);

  const needsRoutineEditor = parsed != null && kind === 'routine' && !(parsed.kind === 'routine' && !parsed.needsRoutineEditor);
  const autocompleteOpen = trailingHashToken(input) != null;

  const spaceColorForToken = (text: string) => {
    const [, raw, proj] = /^#([\w-]+)(?:\/([\w-]+))?$/.exec(text) ?? [];
    const space = (spaces ?? []).find((sp) => slugify(sp.name).startsWith(raw ?? ''));
    if (!space) return undefined;
    if (proj && !space.projects.some((p) => slugify(p.name).startsWith(proj ?? ''))) return undefined;
    return colorProps(space.color);
  };

  const submit = (openEditor: boolean) => {
    if (!parsed || !kind || !draft) return;
    if (openEditor || needsRoutineEditor) {
      openItemEditor(kind, draft);
      setOpen(false);
      return;
    }
    createItem(kind, draft, spaces);
    setOpen(false);
  };

  const onPickSpace = (replacement: string) => {
    const m = /(^|\s)(#[\w-]*)$/.exec(input);
    const start = m ? (m.index ?? 0) + (m[1]?.length ?? 0) : input.length;
    setInput(input.slice(0, start) + replacement);
  };

  if (breakpoint !== 'mobile') return null;
  if (!open) return null;

  return (
    <Sheet open onClose={() => setOpen(false)} hideHeader detent={92}>
      <div className="mw-qa-header">
        <button
          type="button"
          className="btn btn--ghost btn--lg"
          style={{ color: 'var(--text-2)', padding: '0 12px' }}
          onClick={() => setOpen(false)}
        >
          {t('quickadd.cancel')}
        </button>
        <Segmented
          value={kind ?? 'task'}
          options={[
            { value: 'task', label: t('quickadd.kind.task') },
            { value: 'event', label: t('quickadd.kind.event') },
            { value: 'routine', label: t('quickadd.kind.routine') },
          ]}
          onChange={(v: Kind) => setOverride(v === parsed?.kind ? null : v)}
        />
        <Button variant="primary" disabled={!parsed || kind == null} onClick={() => submit(false)}>
          {t('quickadd.add')}
        </Button>
      </div>
      <div className="sheet__body" style={{ paddingTop: 4 }}>
        <div className="qa-input-tokens">
          <TokenHighlighter input={input} tokens={parsed?.tokens ?? []} spaceColorForToken={spaceColorForToken} />
          <input
            ref={inputRef}
            className="qa-input"
            value={input}
            placeholder={t('quickadd.placeholder')}
            aria-label={t('quickadd.title')}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit(e.metaKey || e.ctrlKey);
              }
            }}
          />
          {autocompleteOpen && <SpaceAutocomplete input={input} spaces={spaces} onPick={onPickSpace} />}
        </div>
        {parsed && (
          <ParseChips
            parsed={kind === parsed.kind ? parsed : { ...parsed, kind: kind as Kind, draft: draft ?? parsed.draft }}
            spaces={spaces}
            tz={tz}
          />
        )}
        {needsRoutineEditor && (
          <div className="qa-notice">
            <span>{t('quickadd.needsRoutineEditor')}</span>
            <Button variant="secondary" size="sm" onClick={() => submit(true)}>
              {t('quickadd.openRoutineEditor')}
            </Button>
          </div>
        )}
      </div>
      <div className="mw-qa-actions">
        <Button variant="secondary" size="sm" disabled={!parsed || kind == null} onClick={() => submit(true)}>
          {t('quickadd.openFullEditor')}
        </Button>
      </div>
      <div className="mw-helper" aria-label={t('quickadd.helperLabel')}>
        {HELPER_KEYS.map((key) => (
          <button key={key} type="button" onClick={() => setInput((value) => `${value}${key} `)}>
            {key}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function minimalDraft(kind: Kind, parsed: QuickAddResult, tz: string, today: string): TaskDraft | EventDraft | RoutineDraft {
  const spaceId = (parsed.draft as { spaceId: string }).spaceId;
  const estimateMin = (parsed.draft as { estimateMin?: number }).estimateMin ?? 60;
  const priority = (parsed.draft as { priority?: number }).priority ?? 3;
  const base = { spaceId, title: parsed.title };
  if (kind === 'task') return { ...base, estimateMin, priority } as TaskDraft;
  if (kind === 'event') return { ...base, tz, allDay: true, startDate: today, endDate: today } as EventDraft;
  return { ...base, mode: 'fixed', schedule: [], estimateMin, priority } as RoutineDraft;
}

/** Open the full editor for an item (drawer feature is present at boot). */
function openItemEditor(kind: Kind, draft: TaskDraft | EventDraft | RoutineDraft): void {
  if (kind === 'routine') openRoutineDrawer('new', draft as RoutineDraft);
  else if (kind === 'event') openEventDrawer('new', draft as EventDraft);
  else openTaskDrawer('new', draft as TaskDraft);
}

function createItem(kind: Kind, draft: TaskDraft | EventDraft | RoutineDraft, spaces?: SpaceDTO[]): void {
  // Fill the space when the parser had no #space token and no last-used space.
  const spaceId = (draft as { spaceId?: string }).spaceId || spaces?.find((s) => s.visible && s.archivedAt == null)?.id || '';
  const body = { ...(draft as Record<string, unknown>), id: newId(), spaceId };
  if (kind === 'task') runAction(createTaskAction, { body });
  else if (kind === 'event') runAction(createEventAction, { body });
  else runAction(createRoutineAction, { body });
}
