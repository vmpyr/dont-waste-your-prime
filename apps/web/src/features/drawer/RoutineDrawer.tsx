// Routine drawer (wide 680px): fixed/flexible schedule with live
// preview, note-template builder, stats, archive/delete. Schedule edits are
// disabled offline; other fields debounced-commit on Save.
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  listRoutines,
  newId,
  type FlexibleRule,
  type Id,
  type LocalDate,
  type Priority,
  type RecurrenceRule,
  type ReminderRule,
  type RoutineDetailDTO,
  type RoutineDraft,
  type RoutineMode,
  type SpaceDTO,
  type TemplateField,
  type TemplateValues,
  type TimeZone,
  type Weekday,
} from '@prime/contracts';
import { compilePreset } from '@prime/core/recurrence';
import { formatDayLabel } from '@prime/core/format';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useAction } from '../../api/actions.ts';
import { useMe, useSpaces } from '../../hooks/useQueries.ts';
import {
  createRoutineAction,
  patchRoutineAction,
  archiveRoutineAction,
  unarchiveRoutineAction,
  deleteRoutineAction,
} from './actions.ts';
import { useOnline } from '../../hooks/useOnline.ts';
import { Icon } from '../../icons/sprite.tsx';
import {
  Button,
  DateInput,
  Dialog,
  Drawer,
  MarkdownEditor,
  Segmented,
  Select,
} from '../../ui/index.ts';
import { useToasts } from '../../state/toasts.ts';
import { undoLast } from '../../state/undo.ts';
import { useUi } from '../../state/ui.ts';
import { useDrawerFeature } from './state.ts';
import { useRoutineDetail, isRoutineDetail } from './hooks.ts';
import { RuleRowsEditor } from './RuleRowsEditor.tsx';
import { FlexibleEditor } from './FlexibleEditor.tsx';
import { PreviewPanel } from './PreviewPanel.tsx';
import { TemplateBuilder } from './TemplateBuilder.tsx';
import { RoutineStats } from './RoutineStats.tsx';
import { RemindersEditor } from './RemindersEditor.tsx';
import { EndsEditor } from './EndsEditor.tsx';
import { EstimateSelect, SectionHead, SpaceSelect, Stepper, WeekdayChips } from './bits.tsx';
import {
  buildAdvancedRule,
  ruleToRows,
  setRuleEnds,
  setRuleInterval,
  setRuleStartsOn,
  toggleRuleException,
  validateRows,
} from './recurrence.ts';

type SectionId = 'schedule' | 'details' | 'template' | 'stats';

export function RoutineDrawer({ id, initialTab, onClose }: { id: string; initialTab?: string; onClose?: () => void }) {
  const { t } = useTranslation('drawer');
  const close = onClose ?? (() => useUi.getState().closeDrawer());
  const isNew = id === 'new';
  const { data: fetched } = useRoutineDetail(isNew ? undefined : id);
  const { data: routines = [] } = useQuery({
    queryKey: queryKeys.routines(),
    queryFn: () => api(listRoutines, {}).then((r) => r.data),
  });
  // Fixture-mode fallback: detail endpoint may be absent → use the list row.
  const routine: RoutineDetailDTO | undefined = isNew
    ? undefined
    : isRoutineDetail(fetched)
      ? fetched
      : (routines.find((r) => r.id === id) as RoutineDetailDTO | undefined);

  const { data: spaces = [] } = useSpaces();
  const { data: me } = useMe();
  const online = useOnline();
  const newDraft = useDrawerFeature((s) => s.newRoutineDraft);
  const setNewDraft = useDrawerFeature((s) => s.setNewRoutineDraft);
  const draft = useMemo(() => (isNew ? buildDraftFromDraft(newDraft) : null), [isNew, newDraft]);

  const [section, setSection] = useState<SectionId>((initialTab as SectionId) || 'schedule');

  // ---- editable draft fields ----
  const [title, setTitle] = useState('');
  const defaultSpaceId = isNew
    ? draft?.spaceId ||
      me?.settings.lastUsedSpaceId ||
      spaces.find((s) => s.visible && s.archivedAt == null)?.id ||
      spaces.find((s) => s.archivedAt == null)?.id ||
      ''
    : '';
  const [spaceId, setSpaceId] = useState<Id>(defaultSpaceId);
  const [projectId, setProjectId] = useState<Id | null>(null);
  const [mode, setMode] = useState<RoutineMode>('fixed');
  const [priority, setPriority] = useState<Priority>(3);
  const [estimateMin, setEstimateMin] = useState(60);
  const [remindersMode, setRemindersMode] = useState<'inherit' | 'custom' | 'none'>('inherit');
  const [reminders, setReminders] = useState<ReminderRule[]>([]);
  const [noteTemplate, setNoteTemplate] = useState<TemplateField[]>([]);
  const [defaultNotesMd, setDefaultNotesMd] = useState('');
  // schedule drafts (fixed + flexible)
  const [rule, setRule] = useState<RecurrenceRule | null>(null);
  const [flexRule, setFlexRule] = useState<FlexibleRule | null>(null);
  const [saveNotice, setSaveNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [previewValues, setPreviewValues] = useState<TemplateValues>({});

  const tz: TimeZone = me?.settings.timezone ?? 'UTC';

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (draft) {
      setTitle(draft.title ?? '');
      setSpaceId(draft.spaceId);
      setProjectId(draft.projectId ?? null);
      setMode(draft.mode);
      setEstimateMin(draft.estimateMin ?? 60);
      setPriority(draft.priority ?? 3);
      setRemindersMode(draft.remindersMode ?? 'inherit');
      setReminders(draft.reminders ?? []);
      setNoteTemplate(draft.noteTemplate ?? []);
      setDefaultNotesMd(draft.defaultNotesMd ?? '');
      const seg = draft.schedule[0];
      if (seg) {
        if (seg.mode === 'fixed') setRule({ ...seg.rule });
        else setFlexRule({ ...seg.rule });
      }
      return;
    }
    if (!routine) return;
    setTitle(routine.title);
    setSpaceId(routine.spaceId);
    setProjectId(routine.projectId);
    setMode(routine.mode);
    setEstimateMin(routine.estimateMin);
    setPriority(routine.priority);
    setRemindersMode(routine.remindersMode);
    setReminders(routine.reminders);
    setNoteTemplate(routine.noteTemplate);
    setDefaultNotesMd(routine.defaultNotesMd);
    const current = currentSegment(routine.schedule, todayIn(tz));
    if (current) {
      if (current.mode === 'fixed') setRule({ ...current.rule });
      else setFlexRule({ ...current.rule });
    }
  }, [routine, draft, tz]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // First-open only: seed a default rule for the chosen mode. Functional
  // updates never override a rule that a draft/preset applied first — the
  // default must not clobber quick-add weekdays etc. on the first commit.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRule((prev) => prev ?? defaultFixedRule(todayIn(tz)));
    setFlexRule((prev) => prev ?? defaultFlexibleRule(todayIn(tz)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Drop the new-routine draft once it's consumed.
  useEffect(() => {
    if (isNew && newDraft) setNewDraft(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew]);

  // Spaces/settings arrive async — backfill the default space afterwards.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isNew && !spaceId && defaultSpaceId) setSpaceId(defaultSpaceId);
  }, [isNew, spaceId, defaultSpaceId]);

  const patch = useAction(patchRoutineAction);
  const create = useAction(createRoutineAction);
  const archive = useAction(archiveRoutineAction);
  const unarchive = useAction(unarchiveRoutineAction);
  const deleteRoutine = useAction(deleteRoutineAction);
  const toasts = useToasts.getState();

  const scheduleLocked = !online;
  const space = spaces.find((s) => s.id === spaceId);

  function onSave(): void {
    const body: Record<string, unknown> = {
      title: title.trim() || t('header.routineTitlePlaceholder'),
      spaceId,
      projectId,
      mode,
      estimateMin,
      priority,
      remindersMode,
      reminders,
      noteTemplate,
      defaultNotesMd,
    };
    if (mode === 'fixed' && rule) {
      body.schedule = [{ effectiveFrom: todayIn(tz), mode: 'fixed', rule }];
    } else if (mode === 'flexible' && flexRule) {
      body.schedule = [{ effectiveFrom: todayIn(tz), mode: 'flexible', rule: flexRule }];
    }
    setSaveError(null);
    if (isNew) {
      // Keep the drawer open until the server confirms: a failed save must
      // not discard the input (errors show inline instead).
      const mutationId = create.run({
        body: { baseVersion: 0, id: newId(), ...body },
        __callbacks: {
          onSuccess: () => close(),
          rollback: () => setSaveError(t('errors.couldNotSave')),
        },
      });
      if (!mutationId) setSaveError(t('errors.couldNotSave'));
    } else {
      patch.run({ params: { id }, body: { baseVersion: routine?.version ?? 0, ...body } });
      setSaveNotice(true);
    }
  }

  const headerStatus =
    routine?.archivedAt != null
      ? t('status.archived', { date: formatDayLabel(localDateOf(routine.archivedAt)) })
      : routine?.stats
        ? t('status.activeStreak', { streak: routine.stats.currentStreak, adherence: Math.round((routine.stats.adherence.all ?? 0) * 100) })
        : '';

  return (
    <Drawer
      open
      onClose={close}
      width={680}
      header={
        <div className="dr-header">
          <div className="dr-header__row">
            <Icon name="repeat" className="dr-typeicon" />
            <input
              className="drawer__title dr-title"
              value={title}
              aria-label={t('header.routineTitlePlaceholder')}
              placeholder={t('header.routineTitlePlaceholder')}
              onChange={(e) => setTitle(e.target.value)}
            />
            {routine?.archivedAt != null && <span className="badge badge--archived">{t('status.archived', { date: '' })}</span>}
            <div className="dr-actions">
              {routine?.archivedAt != null && (
                <Button variant="secondary" size="sm" onClick={() => unarchive.run({ params: { id }, body: {} })}>
                  {t('common.restore')}
                </Button>
              )}
            </div>
          </div>
          <div className="dr-status">
            <span>{headerStatus}</span>
          </div>
        </div>
      }
      tabs={
        <div className="dr-rnav">
          <RoutineNavItem active={section === 'schedule'} label={t('tabs.schedule')} onClick={() => setSection('schedule')} />
          <RoutineNavItem active={section === 'details'} label={t('tabs.details')} onClick={() => setSection('details')} />
          <RoutineNavItem active={section === 'template'} label={t('tabs.template')} onClick={() => setSection('template')} />
          <RoutineNavItem active={section === 'stats'} label={t('tabs.stats')} onClick={() => setSection('stats')} />
        </div>
      }
      footer={
        isNew ? (
          <>
            <Button variant="secondary" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" disabled={!canSave()} onClick={onSave}>
              {t('common.create')}
            </Button>
          </>
        ) : (
          <div className="dr-rfooter" style={{ width: '100%' }}>
            <div className="dr-rfooter__left">
              {routine?.archivedAt == null && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    archive.run({ params: { id }, body: {} });
                    toasts.show({ variant: 'default', message: t('toast.routineArchived'), duration: 6000, actions: [{ label: t('toast.undo'), onClick: () => void undoLast() }] });
                  }}
                >
                  {t('routine.archiveRoutine')}
                </Button>
              )}
              <Button variant="danger-ghost" size="sm" onClick={() => setConfirmDelete(true)}>
                {t('routine.deletePermanently')}
              </Button>
            </div>
            <Button variant="primary" disabled={!canSave()} onClick={onSave}>
              {t('common.save')}
            </Button>
          </div>
        )
      }
    >
      {saveNotice && !isNew && (
        <div className="banner banner--info" style={{ marginBottom: 10 }}>
          <Icon name="info" />
          <div className="banner__body">{t('details.appliesFromToday')}</div>
        </div>
      )}
      {saveError && (
        <div className="banner banner--error" style={{ marginBottom: 10 }} role="alert">
          <Icon name="alert-circle" />
          <div className="banner__body">{saveError}</div>
        </div>
      )}
      {!canSave() && (
        <div className="banner banner--error" style={{ marginBottom: 10 }} role="alert">
          <Icon name="alert-circle" />
          <div className="banner__body">{saveDisabledReason()}</div>
        </div>
      )}
      {scheduleLocked && (
        <div className="dr-offline-note" style={{ marginBottom: 10 }}>
          <Icon name="wifi-off" />
          {t('routine.scheduleOffline')}
        </div>
      )}
      <div className="dr-rbody">
        <div className="dr-rmain">
          {section === 'schedule' && (
            <ScheduleSection
              spaces={spaces}
              spaceId={spaceId}
              projectId={projectId}
              setSpaceId={(sid, pid) => {
                setSpaceId(sid);
                setProjectId(pid);
              }}
              mode={mode}
              setMode={(m) => setMode(m)}
              rule={rule}
              setRule={setRule}
              flexRule={flexRule}
              setFlexRule={setFlexRule}
              disabled={scheduleLocked}
            />
          )}
          {section === 'details' && (
            <DetailsSection
              priority={priority}
              setPriority={setPriority}
              estimateMin={estimateMin}
              setEstimateMin={setEstimateMin}
              remindersMode={remindersMode}
              reminders={reminders}
              setRemindersMode={setRemindersMode}
              setReminders={setReminders}
              space={space}
              defaultNotesMd={defaultNotesMd}
              setDefaultNotesMd={setDefaultNotesMd}
            />
          )}
          {section === 'template' && (
            <TemplateBuilder
              fields={noteTemplate}
              onChange={setNoteTemplate}
              previewValues={previewValues}
              onPreviewValuesChange={setPreviewValues}
            />
          )}
          {section === 'stats' && routine?.stats && <RoutineStats stats={routine.stats} color={space?.color} />}
        </div>
        {section === 'schedule' && (
          <div className="dr-rpreview">
            <PreviewPanel
              mode={mode}
              rule={(mode === 'fixed' ? rule : flexRule) ?? defaultFixedRule(todayIn(tz))}
              color={space?.color}
              weekStart={me?.settings.resolvedLocale?.weekStart ?? 1}
              disabled={scheduleLocked}
            />
          </div>
        )}
      </div>
      {confirmDelete && !isNew && routine && (
        <Dialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={t('routine.deleteConfirmTitle', { title: routine.title })}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const snapshot = routine;
                  deleteRoutine.run({ params: { id }, snapshot });
                  setConfirmDelete(false);
                  close();
                  toasts.show({ variant: 'default', message: t('toast.routineDeleted'), duration: 8000, actions: [{ label: t('toast.undo'), onClick: () => void undoLast() }] });
                }}
              >
                {t('routine.deleteConfirmAction')}
              </Button>
            </>
          }
        >
          <p>{t('routine.deleteConfirmBody', { count: 0 })}</p>
        </Dialog>
      )}
    </Drawer>
  );

  function canSave(): boolean {
    if (title.trim() === '' && !isNew) return false;
    if (isNew && title.trim() === '') return false;
    if (spaceId === '') return false;
    if (mode === 'fixed' && rule) return !hasRuleErrors(rule);
    if (mode === 'flexible' && flexRule) return flexibleRuleValid(flexRule);
    return true;
  }

  /** Why Create/Save is currently disabled (mirrors canSave, same order). */
  function saveDisabledReason(): string {
    if (isNew && title.trim() === '') return t('errors.titleRequired');
    if (spaceId === '') return t('errors.spaceRequired');
    if (mode === 'fixed' && rule) {
      const errors = ruleErrors(rule);
      if (errors.some((e) => e.weekdayRequired)) return t('errors.weekdayRequired');
      if (errors.some((e) => e.slotErrors.some(Boolean))) return t('errors.endAfterStart');
      return t('errors.invalidSlot');
    }
    if (mode === 'flexible' && flexRule) {
      const bad = flexRule.windows.find((w) => w.weekdays.length === 0);
      if (bad) return t('errors.weekdayRequired');
      const badTime = flexRule.windows.find((w) => w.end <= w.start);
      if (badTime) return t('errors.endAfterStart');
    }
    return '';
  }
}

// ---- schedule section -----------------------------------------------------

function ScheduleSection({
  spaces,
  spaceId,
  projectId,
  setSpaceId,
  mode,
  setMode,
  rule,
  setRule,
  flexRule,
  setFlexRule,
  disabled,
}: {
  spaces: SpaceDTO[];
  spaceId: Id;
  projectId: Id | null;
  setSpaceId: (sid: Id, pid: Id | null) => void;
  mode: RoutineMode;
  setMode: (m: RoutineMode) => void;
  rule: RecurrenceRule | null;
  setRule: (r: RecurrenceRule | null) => void;
  flexRule: FlexibleRule | null;
  setFlexRule: (r: FlexibleRule) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation('drawer');
  return (
    <div>
      <div className="dr-prop">
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.space')}</span>
          <span className="dr-prop__value">
            <SpaceSelect spaces={spaces} spaceId={spaceId} projectId={projectId} onChange={setSpaceId} includeProject />
          </span>
        </div>
        <div className="dr-prop__row dr-prop__row--top">
          <span className="dr-prop__label" style={{ marginTop: 3 }}>
            {t('details.mode')}
          </span>
          <div className="dr-mode">
            <Segmented
              options={[
                { value: 'fixed', label: t('details.fixed') },
                { value: 'flexible', label: t('details.flexible') },
              ]}
              value={mode}
              onChange={setMode}
            />
            <span className="fs-11 text-3">{mode === 'fixed' ? t('details.fixedHint') : t('details.flexibleHint')}</span>
          </div>
        </div>
      </div>
      {mode === 'fixed' ? (
        <FixedSchedule rule={rule} onChange={setRule} disabled={disabled} />
      ) : (
        flexRule && (
          <div className="dr-section">
            <SectionHead title={t('routine.frequency')} />
            <FlexibleEditor value={flexRule} onChange={setFlexRule} disabled={disabled} />
          </div>
        )
      )}
    </div>
  );
}

function FixedSchedule({ rule, onChange, disabled }: { rule: RecurrenceRule | null; onChange: (r: RecurrenceRule | null) => void; disabled: boolean }) {
  const { t } = useTranslation('drawer');
  if (!rule) return null;
  const advanced = rule.preset === 'advanced';
  const rows = advanced ? rule.rows ?? [] : ruleToRows(rule);
  const weekdayRelevant = weekdayRelevantFor(rule);
  const errors = ruleErrors(rule);
  const current = rule;

  function applyPreset(preset: RecurrenceRule['preset']): void {
    if (preset === 'advanced') {
      onChange(buildAdvancedRule(current.rows ?? ruleToRows(current), { interval: current.interval, startsOn: current.startsOn, ends: current.ends, exceptions: current.exceptions }));
      return;
    }
    const date = Temporal.PlainDate.from(current.startsOn);
    onChange(
      compilePreset({
        preset,
        startsOn: current.startsOn,
        ends: current.ends,
        exceptions: current.exceptions,
        slots: [current.slots?.[0] ?? { start: '09:00', end: '10:00' }],
        weekdays: current.rows?.[0]?.weekdays ?? [date.dayOfWeek as Weekday],
        weeklyInterval: current.interval,
        everyDays: current.interval,
        day: date.day,
        month: date.month,
        yearDay: date.day,
      }),
    );
  }

  return (
    <div className="dr-section">
      <SectionHead title={t('routine.rules')}>
        <Select style={{ width: 136 }} value={rule.preset} disabled={disabled} onChange={(e) => applyPreset(e.target.value as RecurrenceRule['preset'])}>
          <option value="advanced">{t('routine.advanced')}</option>
          <option value="daily">{t('details.daily')}</option>
          <option value="weekdays">{t('details.weekdays')}</option>
          <option value="weekly">{t('details.weekly')}…</option>
          <option value="every_n_days">{t('details.everyNDays')}</option>
          <option value="monthly_day">{t('routine.monthlyDay')}</option>
          <option value="monthly_nth">{t('routine.monthlyNth')}</option>
          <option value="yearly">{t('details.yearly')}</option>
        </Select>
      </SectionHead>

      {rule.preset === 'weekly' && !advanced && (
        <div className="dr-rule-row__head" style={{ padding: '8px 10px' }}>
          <WeekdayChips
            value={rule.rows?.[0]?.weekdays ?? [1]}
            onChange={(wds) => onChange({ ...rule, rows: [{ weekdays: wds, slots: rule.rows?.[0]?.slots ?? rule.slots ?? [] }] })}
            disabled={disabled}
          />
        </div>
      )}
      {rule.preset === 'monthly_day' && !advanced && (
        <MonthDayLine day={rule.monthly?.mode === 'day' ? rule.monthly.day : 1} onChange={(day) => onChange({ ...rule, monthly: { mode: 'day', day } })} disabled={disabled} />
      )}
      {rule.preset === 'monthly_nth' && !advanced && (
        <MonthNthLine rule={rule} onChange={onChange} disabled={disabled} />
      )}
      {rule.preset === 'yearly' && !advanced && (
        <YearlyLine rule={rule} onChange={onChange} disabled={disabled} />
      )}

      <RuleRowsEditor
        rows={advanced ? rule.rows ?? [] : rows}
        onChange={(next) => {
          if (advanced) onChange({ ...rule, rows: next });
          else onChange({ ...rule, slots: next[0]?.slots ?? [] });
        }}
        locked={!advanced}
        hideWeekdays={!weekdayRelevant}
        disabled={disabled}
      />
      {errors.some((e) => e.weekdayRequired) && (
        <div className="dr-rule-row__err" style={{ marginTop: 6 }}>
          <Icon name="alert-circle" />
          {t('errors.weekdayRequired')}
        </div>
      )}
      {errors.some((e) => e.slotErrors.some(Boolean)) && (
        <div className="dr-rule-row__err" style={{ marginTop: 6 }}>
          <Icon name="alert-circle" />
          {t('errors.endAfterStart')}
        </div>
      )}

      <div className="dr-pair" style={{ marginTop: 14 }}>
        <div className="field">
          <label className="field__label">{t('routine.repeatEvery')}</label>
          <span className="dr-inline">
            <Stepper value={rule.interval} onChange={(interval) => onChange(setRuleInterval(rule, interval))} label="Interval" disabled={disabled} />
            <Select style={{ width: 74 }} value={rule.freq} disabled={disabled} onChange={(e) => onChange({ ...rule, freq: e.target.value as RecurrenceRule['freq'] })}>
              <option value="daily">{t('routine.day')}</option>
              <option value="weekly">{t('routine.week')}</option>
              <option value="monthly">{t('routine.month')}</option>
              <option value="yearly">{t('routine.year')}</option>
            </Select>
          </span>
        </div>
        <div className="field">
          <label className="field__label">{t('routine.starts')}</label>
          <DateInput value={rule.startsOn} onChange={(d) => onChange(setRuleStartsOn(rule, d))} />
        </div>
      </div>
      <div className="dr-pair" style={{ marginTop: 12 }}>
        <div className="field">
          <label className="field__label">{t('routine.ends')}</label>
          <EndsEditor ends={rule.ends} onChange={(ends) => onChange(setRuleEnds(rule, ends))} disabled={disabled} />
        </div>
        <div className="field">
          <label className="field__label">{t('routine.exceptions')}</label>
          <ExceptionsEditor exceptions={rule.exceptions} onChange={(d) => onChange(toggleRuleException(rule, d))} disabled={disabled} />
        </div>
      </div>
    </div>
  );
}

function ExceptionsEditor({ exceptions, onChange, disabled }: { exceptions: LocalDate[]; onChange: (d: LocalDate) => void; disabled?: boolean }) {
  const { t } = useTranslation('drawer');
  const [adding, setAdding] = useState(false);
  return (
    <div className="dr-exc">
      {exceptions.map((date) => (
        <span key={date} className="dr-excchip">
          <Icon name="calendar" />
          {formatDayLabel(date)}
          <button className="dr-excchip__x" aria-label={t('routine.removeException')} onClick={() => onChange(date)}>
            <Icon name="x" />
          </button>
        </span>
      ))}
      {adding && (
        <DateInput
          value={null}
          onChange={(d) => {
            onChange(d);
            setAdding(false);
          }}
        />
      )}
      <Button variant="ghost" size="sm" style={{ padding: '0 6px' }} disabled={disabled} onClick={() => setAdding(true)}>
        <Icon name="plus" />
        {t('routine.addException')}
      </Button>
    </div>
  );
}

function MonthDayLine({ day, onChange, disabled }: { day: number; onChange: (d: number) => void; disabled?: boolean }) {
  const { t } = useTranslation('drawer');
  return (
    <div className="dr-rule-row__head" style={{ padding: '8px 10px' }}>
      <span className="fs-12 text-3">{t('details.monthlyOnDay')}</span>
      <Select style={{ width: 92 }} value={day} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </Select>
    </div>
  );
}

function MonthNthLine({ rule, onChange, disabled }: { rule: RecurrenceRule; onChange: (r: RecurrenceRule) => void; disabled?: boolean }) {
  const { t } = useTranslation('drawer');
  const month = rule.monthly?.mode === 'nth' ? rule.monthly : { mode: 'nth' as const, nth: 1 as const, weekday: 1 as Weekday };
  const ordinals = ['1st', '2nd', '3rd', '4th', 'last'];
  return (
    <div className="dr-rule-row__head" style={{ padding: '8px 10px' }}>
      <span className="fs-12 text-3">{t('details.monthlyNthOn')}</span>
      <Select style={{ width: 84 }} value={month.nth} disabled={disabled} onChange={(e) => onChange({ ...rule, monthly: { mode: 'nth', nth: Number(e.target.value) as 1 | 2 | 3 | 4 | -1, weekday: month.weekday } })}>
        {ordinals.map((o, i) => (
          <option key={o} value={i + 1}>
            {o}
          </option>
        ))}
        <option value={-1}>{t('routine.last')}</option>
      </Select>
      <WeekdayChips value={[month.weekday]} onChange={(wds) => onChange({ ...rule, monthly: { mode: 'nth', nth: month.nth, weekday: wds[0] ?? 1 } })} disabled={disabled} />
    </div>
  );
}

function YearlyLine({ rule, onChange, disabled }: { rule: RecurrenceRule; onChange: (r: RecurrenceRule) => void; disabled?: boolean }) {
  const { t } = useTranslation('drawer');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return (
    <div className="dr-rule-row__head" style={{ padding: '8px 10px' }}>
      <span className="fs-12 text-3">{t('details.yearlyOn')}</span>
      <Select style={{ width: 84 }} value={rule.yearly?.month ?? 1} disabled={disabled} onChange={(e) => onChange({ ...rule, yearly: { month: Number(e.target.value), day: rule.yearly?.day ?? 1 } })}>
        {months.map((m, i) => (
          <option key={m} value={i + 1}>
            {m}
          </option>
        ))}
      </Select>
      <Select style={{ width: 72 }} value={rule.yearly?.day ?? 1} disabled={disabled} onChange={(e) => onChange({ ...rule, yearly: { month: rule.yearly?.month ?? 1, day: Number(e.target.value) } })}>
        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </Select>
    </div>
  );
}

// ---- details section ------------------------------------------------------

function DetailsSection({
  priority,
  setPriority,
  estimateMin,
  setEstimateMin,
  remindersMode,
  reminders,
  setRemindersMode,
  setReminders,
  space,
  defaultNotesMd,
  setDefaultNotesMd,
}: {
  priority: Priority;
  setPriority: (p: Priority) => void;
  estimateMin: number;
  setEstimateMin: (m: number) => void;
  remindersMode: 'inherit' | 'custom' | 'none';
  reminders: ReminderRule[];
  setRemindersMode: (m: 'inherit' | 'custom' | 'none') => void;
  setReminders: (r: ReminderRule[]) => void;
  space: SpaceDTO | undefined;
  defaultNotesMd: string;
  setDefaultNotesMd: (v: string) => void;
}) {
  const { t } = useTranslation('drawer');
  return (
    <div>
      <div className="dr-prop">
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.estimate')}</span>
          <span className="dr-prop__value">
            <EstimateSelect value={estimateMin} onChange={setEstimateMin} />
          </span>
        </div>
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.priority')}</span>
          <span className="dr-prop__value">
            <Segmented
              options={[
                { value: '1', label: 'P1' },
                { value: '2', label: 'P2' },
                { value: '3', label: 'P3' },
                { value: '4', label: 'P4' },
              ]}
              value={String(priority)}
              onChange={(v) => setPriority(Number(v) as Priority)}
            />
          </span>
        </div>
        <div className="dr-prop__row dr-prop__row--top">
          <span className="dr-prop__label" style={{ marginTop: 3 }}>
            {t('details.reminders')}
          </span>
          <RemindersEditor
            mode={remindersMode}
            rules={reminders}
            onChange={(m, r) => {
              if (m === 'custom') {
                setRemindersMode('custom');
                setReminders(r);
              } else {
                setRemindersMode(m);
              }
            }}
            inheritSourceName={space?.name ?? ''}
            inheritRules={space?.defaultReminders ?? []}
            inheritEmptyLabel={t('reminders.noDefault')}
          />
        </div>
      </div>
      <div className="dr-section">
        <SectionHead title={t('details.defaultNotes')} />
        <MarkdownEditor value={defaultNotesMd} onChange={setDefaultNotesMd} />
        <span className="fs-11 text-3">{t('details.notesHint')}</span>
      </div>
    </div>
  );
}

// ---- small bits -----------------------------------------------------------

function RoutineNavItem({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button className={['dr-rnav__item', active && 'is-active'].filter(Boolean).join(' ')} onClick={onClick}>
      {label}
    </button>
  );
}

// ---- pure helpers ---------------------------------------------------------

function currentSegment(schedule: RoutineDetailDTO['schedule'], today: LocalDate) {
  const applicable = schedule.filter((s) => s.effectiveFrom <= today);
  const pool = applicable.length > 0 ? applicable : schedule;
  return pool[pool.length - 1];
}

function defaultFixedRule(today: LocalDate): RecurrenceRule {
  return {
    preset: 'weekly',
    freq: 'weekly',
    interval: 1,
    rows: [{ weekdays: [todayWeekdayOrMon(today)], slots: [{ start: '09:00', end: '10:00' }] }],
    startsOn: today,
    ends: { type: 'never' },
    exceptions: [],
  };
}

function defaultFlexibleRule(today: LocalDate): FlexibleRule {
  return {
    count: 3,
    period: 'week',
    durationMin: 90,
    windows: [],
    minGapDays: 1,
    startsOn: today,
    ends: { type: 'never' },
  };
}

function todayWeekdayOrMon(today: LocalDate): Weekday {
  return Temporal.PlainDate.from(today).dayOfWeek as Weekday;
}

function todayIn(tz?: TimeZone): LocalDate {
  const z = tz
    ? Temporal.Now.zonedDateTimeISO(tz)
    : Temporal.Now.zonedDateTimeISO();
  return z.toPlainDate().toString() as LocalDate;
}

function localDateOf(t: number): LocalDate {
  return Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO('UTC').toPlainDate().toString() as LocalDate;
}

function buildDraftFromDraft(draft: RoutineDraft | null): RoutineDraft | null {
  return draft;
}

/** Flexible rules need ≥1 weekday per window and end > start (contract). */
function flexibleRuleValid(rule: FlexibleRule): boolean {
  return rule.windows.every((w) => w.weekdays.length > 0 && w.end > w.start);
}

/** Freq/preset dimension where the user picks weekdays directly. */
function weekdayRelevantFor(rule: RecurrenceRule): boolean {
  return rule.preset === 'advanced' || rule.preset === 'weekly' || rule.preset === 'weekdays' || rule.preset === 'daily';
}

/** Row validation; the weekday dimension is skipped for monthly/yearly presets. */
function ruleErrors(rule: RecurrenceRule): ReturnType<typeof validateRows> {
  const rows = rule.preset === 'advanced' ? rule.rows ?? [] : ruleToRows(rule);
  if (weekdayRelevantFor(rule)) return validateRows(rows);
  return rows.map((r) => ({ weekdayRequired: false, slotErrors: r.slots.map((s) => s.end <= s.start) }));
}

/** True when the fixed rule blocks saving. */
function hasRuleErrors(rule: RecurrenceRule): boolean {
  return ruleErrors(rule).some((e) => e.weekdayRequired || e.slotErrors.some(Boolean));
}
