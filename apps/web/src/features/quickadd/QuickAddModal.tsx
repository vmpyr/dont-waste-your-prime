// Quick-add modal: spotlight 640px at 20% top, live token parse + chips,
// space autocomplete after `#`, Enter = Add, Mod+Enter = create & open editor.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newId, type EventDraft, type RoutineDraft, type TaskDraft, type Weekday } from '@prime/contracts';
import { parseQuickAdd, type QuickAddResult } from '@prime/core/quickadd';
import { toLocal } from '@prime/core/time';
import { Button, Icon, Kbd, Segmented } from '../../ui/index.ts';
import { runAction } from '../completion/runAction.ts';
import { useMe, useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { useResolvedLocale } from '../../hooks/useResolvedLocale.ts';
import { useUi } from '../../state/ui.ts';
import { TokenHighlighter } from './TokenHighlighter.tsx';
import { ParseChips } from './ParseChips.tsx';
import { SpaceAutocomplete, trailingHashToken } from './SpaceAutocomplete.tsx';
import { useQuickAdd } from './store.ts';
import { slugify } from './slug.ts';

type Kind = 'task' | 'event' | 'routine';
const KIND_OPTIONS: Array<{ value: Kind; label: string }> = [
  { value: 'task', label: 'kind.task' },
  { value: 'event', label: 'kind.event' },
  { value: 'routine', label: 'kind.routine' },
];

export function QuickAddModal() {
  const { t } = useTranslation('quickadd');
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

  // Adjust state during render when the modal opens (prefill arrives then).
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

  const kind: Kind | null = !parsed ? null: (override ?? parsed.kind);
  const draft = useMemo(() => {
    if (!parsed || !kind) return null;
    if (kind === parsed.kind) return parsed.draft;
    return minimalDraft(kind, parsed, tz, today);
  }, [parsed, kind, tz, today]);

  const needsRoutineEditor = parsed != null && kind === 'routine' && !(parsed.kind === 'routine' && !parsed.needsRoutineEditor);

  const spaceColorForToken = (text: string) => {
    const [, raw, proj] = /^#([\w-]+)(?:\/([\w-]+))?$/.exec(text) ?? [];
    const space = (spaces ?? []).find((sp) => slugify(sp.name).startsWith(raw ?? ''));
    if (!space) return undefined;
    if (proj && !space.projects.some((p) => slugify(p.name).startsWith(proj ?? ''))) return undefined;
    return `c-${space.color}`;
  };

  if (!open) return null;

  const submit = (openEditor: boolean) => {
    if (!parsed || !kind || !draft) return;
    const canCreate = !needsRoutineEditor;
    if (openEditor || !canCreate) {
      void openItemEditor(kind, draft as never);
      setOpen(false);
      return;
    }
    createItem(kind, draft as never);
    setOpen(false);
  };

  const onPickSpace = (replacement: string) => {
    const m = /(^|\s)(#[\w-]*)$/.exec(input);
    const start = m ? (m.index ?? 0) + (m[1]?.length ?? 0): input.length;
    setInput(input.slice(0, start) + replacement);
  };

  const autocompleteOpen = trailingHashToken(input) != null;

  return (
    <div className="scrim qa-scrim" role="presentation" /* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */ onMouseDown={() => setOpen(false)}>
      <div className="qa-modal" role="dialog" aria-modal="true" aria-label={t('title')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="qa-modal__body">
          <div className="qa-input-tokens">
            <TokenHighlighter
              input={input}
              tokens={parsed?.tokens ?? []}
              spaceColorForToken={spaceColorForToken}
            />
            <input
              ref={inputRef}
              className="qa-input"
              value={input}
              placeholder={t('placeholder')}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit(e.metaKey || e.ctrlKey);
                }
              }}
            />
            {autocompleteOpen && (
              <SpaceAutocomplete input={input} spaces={spaces} onPick={onPickSpace} />
            )}
          </div>

          {parsed && (
            <>
              <ParseChips parsed={kind === parsed.kind ? parsed: { ...parsed, kind: kind as Kind, draft: draft as never }} spaces={spaces} tz={tz} />
              <div className="qa-type-row">
                <Segmented
                  value={override ?? parsed.kind}
                  options={KIND_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))}
                  onChange={(v: Kind) => setOverride(v === parsed.kind ? null: v)}
                />
                <span className="qa-type-hint">{t('typeHint')}</span>
              </div>
            </>
          )}

          {needsRoutineEditor && (
            <div className="qa-notice">
              <span>{t('needsRoutineEditor')}</span>
              <Button variant="secondary" size="sm" onClick={() => submit(true)}>
                {t('openRoutineEditor')}
              </Button>
            </div>
          )}

          <details className="qa-cheatsheet">
            <summary>
              <Icon name="keyboard" />
              {t('syntax')} <span className="qa-cheatsheet__sample">{t('syntaxSample')}</span>
            </summary>
            <div className="qa-cheatsheet__code">{t('syntaxDetail')}</div>
          </details>
        </div>

        <div className="qa-modal__footer">
          <Button variant="secondary" onClick={() => submit(true)}>
            {t('openFullEditor')} <Kbd>{t('shiftEnter')}</Kbd>
          </Button>
          <div style={{ flex: 1 }} />
          <Button variant="primary" disabled={!parsed || kind == null} onClick={() => submit(false)}>
            {t('add')} <Kbd>{t('enter')}</Kbd>
          </Button>
        </div>
      </div>
    </div>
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

/** Open the full editor for an item (feature drawers; imported dynamically while
 *  the drawer feature is still landing — silently skipped until it exists). */
async function openItemEditor(kind: Kind, draft: TaskDraft | EventDraft | RoutineDraft): Promise<void> {
  const DRAWER_MODULE = '../drawer/index.ts';
  try {
    const mod = (await import(/* @vite-ignore */ DRAWER_MODULE)) as Record<string, unknown>;
    const openTask = mod.openTaskDrawer as ((id: string) => void) | undefined;
    const openEvent = mod.openEventDrawer as ((key: string) => void) | undefined;
    const openRoutine = mod.openRoutineDrawer as ((id: string, d?: RoutineDraft) => void) | undefined;
    if (kind === 'routine' && openRoutine) openRoutine('new', draft as RoutineDraft);
    else if (kind === 'event' && openEvent) openEvent('new');
    else if (openTask) openTask('new');
  } catch {
    /* drawer feature not present yet — creation still works */
  }
}

function createItem(kind: Kind, draft: TaskDraft | EventDraft | RoutineDraft): void {
  const body = { ...(draft as Record<string, unknown>), id: newId() };
  if (kind === 'task') runAction('createTaskAction', { body });
  else if (kind === 'event') runAction('createEventAction', { body });
  else runAction('createRoutineAction', { body });
}
