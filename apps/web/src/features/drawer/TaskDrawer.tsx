// Task drawer: header actions, status line, tabs
// (Details · Notes · Time log · Activity), completion card, debounced autosave.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  listRoutines,
  newId,
  type LocalDate,
  type LocalTime,
  type Priority,
  type ReminderRule,
  type SpaceDTO,
  type TaskDTO,
  type TaskDraft,
  type TaskDetailDTO,
  type TimeZone,
} from '@prime/contracts';
import { effectiveRules } from '@prime/core/domain';
import { formatDayLabel, formatDuration, formatRange, formatTime } from '@prime/core/format';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useAction } from '../../api/actions.ts';
import { scheduleTaskAction, unscheduleTaskAction } from '../../api/optimistic/tasks.ts';
import { useMe, useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { Icon } from '../../icons/sprite.tsx';
import {
  Button,
  Checkbox,
  DateInput,
  Drawer,
  IconButton,
  MarkdownEditor,
  Popover,
  Segmented,
  Tabs,
  TimeInput,
} from '../../ui/index.ts';
import { useToasts } from '../../state/toasts.ts';
import { undoLast } from '../../state/undo.ts';
import { useUi } from '../../state/ui.ts';
import { useDebouncedAutosave, useTaskDetail } from './hooks.ts';
import {
  patchTaskAction,
  deleteTaskAction,
  deleteRoutineAction,
  duplicateTaskAction,
} from './actions.ts';
import { startTimerAction, stopTimerAction } from '../timer/actions.ts';
import { skipTaskAction } from '../../api/optimistic/tasks.ts';
import { openCompletionGuarded, openSuggestGuarded } from './guards.ts';
import { CompletionCard, completionDeviationLabel, plannedMinutes } from './CompletionCard.tsx';
import { reopenTaskWithUndo } from '../completion/reopen.ts';
import { RemindersEditor } from './RemindersEditor.tsx';
import { TemplateFields } from './TemplateFields.tsx';
import { TimeLog } from './TimeLog.tsx';
import { ActivityTimeline } from './ActivityTimeline.tsx';
import { EstimateSelect, SpaceSelect } from './bits.tsx';
import { openRoutineDrawer, openScopeDialog } from './entries.ts';
import { useDrawerFeature } from './state.ts';
import { createTaskAction } from '../quickadd/actions.ts';

type TabId = 'details' | 'notes' | 'timeLog' | 'activity';

export type TaskDrawerProps = { id: string; initialTab?: string; onClose?: () => void };

export function TaskDrawer(props: TaskDrawerProps) {
  if (props.id === 'new') return <NewTaskDrawer onClose={props.onClose} />;
  return <TaskDrawerContent {...props} />;
}

function TaskDrawerContent({ id, initialTab, onClose }: TaskDrawerProps) {
  const close = onClose ?? (() => useUi.getState().closeDrawer());
  const { t } = useTranslation('drawer');
  const { data: detail, isLoading } = useTaskDetail(id);
  const task = (detail as TaskDetailDTO | undefined)?.task;
  const { data: spaces = [] } = useSpaces();
  const { data: me } = useMe();
  const now = useNow(30_000);

  const [tab, setTab] = useState<TabId>((initialTab as TabId) || 'details');

  // ---- editable draft fields (synced from the server entity) ----
  const [title, setTitle] = useState('');
  const [notesMd, setNotesMd] = useState('');
  const [estimateMin, setEstimateMin] = useState(60);
  const [priority, setPriority] = useState<Priority>(3);
  const [spaceId, setSpaceId] = useState('');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [deadlineAt, setDeadlineAt] = useState<number | null>(null);
  const [deadlineAllDay, setDeadlineAllDay] = useState(false);
  const [remindersMode, setRemindersMode] = useState<'inherit' | 'custom' | 'none'>('inherit');
  const [reminders, setReminders] = useState<ReminderRule[]>([]);
  const [templateValues, setTemplateValues] = useState<Record<string, unknown>>({});

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setNotesMd(task.notesMd);
    setEstimateMin(task.estimateMin);
    setPriority(task.priority);
    setSpaceId(task.spaceId);
    setProjectId(task.projectId);
    setDeadlineAt(task.deadlineAt);
    setDeadlineAllDay(task.deadlineAllDay);
    setRemindersMode(task.remindersMode);
    setReminders(task.reminders);
    setTemplateValues(task.templateValues);
  }, [task]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const patch = useAction(patchTaskAction);
  const schedule = useAction(scheduleTaskAction);
  const unschedule = useAction(unscheduleTaskAction);
  const autosave = useDebouncedAutosave(!!task, (body) => {
    patch.run({ params: { id }, body: { baseVersion: task?.version ?? 0, ...body } });
  });

  const tz: TimeZone = me?.settings.timezone ?? 'UTC';

  if (isLoading || !task) {
    return <TaskDrawerSkeleton onClose={close} />;
  }

  const space = spaces.find((s) => s.id === task.spaceId);
  const project = space?.projects.find((p) => p.id === task.projectId) ?? null;
  const inherited = effectiveRules(
    { remindersMode: task.remindersMode, reminders: task.reminders },
    project,
    space,
    { defaultReminders: me?.settings.defaultReminders ?? [] },
  );

  const saveStatus = autosave.dirty ? t('common.unsaved') : patch.isPending ? t('common.saving') : t('common.saved');

  const applySchedule = (startAt: number, endAt: number): void => {
    if (task.routineId != null && task.occurrenceDate != null && task.periodKey == null) {
      openScopeDialog({
        title: t('task.changeRecurring'),
        itemLabel: occurrenceLabel(task, tz),
        variant: 'edit',
        onApply: (scope) => {
          // The server applies this/following/all to the occurrence here.
          patch.run({
            params: { id: task.id },
            query: { scope },
            body: { baseVersion: task.version, startAt, endAt },
          });
        },
      });
    } else if (task.routineId != null) {
      // flexible-routine occurrence — detach via a scope=this PATCH
      patch.run({
        params: { id: task.id },
        query: { scope: 'this' },
        body: { baseVersion: task.version, startAt, endAt },
      });
    } else {
      // the schedule transition keeps status/detached state consistent
      schedule.run({ params: { id: task.id }, body: { baseVersion: task.version, startAt, endAt } });
    }
  };

  return (
    <Drawer
      open
      onClose={close}
      header={
        <TaskHeader
          task={task}
          tz={tz}
          saveStatus={saveStatus}
          title={title}
          onTitleChange={(v) => {
            setTitle(v);
            autosave.markDirty({ title: v });
          }}
          onClose={close}
        />
      }
      tabs={
        <Tabs
          tabs={[
            { id: 'details', label: t('tabs.details') },
            { id: 'notes', label: t('tabs.notes') },
            { id: 'timeLog', label: t('tabs.timeLog') },
            { id: 'activity', label: t('tabs.activity') },
          ]}
          value={tab}
          onChange={(next) => setTab(next as TabId)}
        />
      }
    >
      {task.missed && (
        <div className="banner banner--warning" style={{ margin: '0 0 10px' }}>
          <Icon name="alert-triangle" />
          <div className="banner__body">
            <span className="banner__title">{t('missedBanner.title', { when: missedWhen(task, tz) })}</span>
            <div className="dr-banner-actions">
              <Button variant="ghost" size="sm" style={{ color: 'var(--warning)' }} onClick={() => void openCompletionGuarded(task.id)}>
                {t('missedBanner.done')}
              </Button>
              <Button variant="ghost" size="sm" style={{ color: 'var(--warning)' }} onClick={() => void openSuggestGuarded(task.id)}>
                {t('missedBanner.reschedule')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                style={{ color: 'var(--warning)' }}
                onClick={() => unschedule.run({ params: { id: task.id }, body: { baseVersion: task.version } })}
              >
                {t('missedBanner.backToUnscheduled')}
              </Button>
              <SkipButton task={task} label={t('missedBanner.skip')} warn />
            </div>
          </div>
        </div>
      )}
      {task.routineId != null && <RoutineBanner routineId={task.routineId} />}

      {tab === 'details' && (
        <DetailsTab
          task={task}
          spaces={spaces}
          tz={tz}
          now={now}
          draft={{
            estimateMin,
            priority,
            spaceId,
            projectId,
            deadlineAt,
            deadlineAllDay,
            remindersMode,
            reminders,
          }}
          setters={{
            estimateMin: (v) => {
              setEstimateMin(v);
              autosave.markDirty({ estimateMin: v });
            },
            priority: (v) => {
              setPriority(v);
              autosave.markDirty({ priority: v });
            },
            setSpaceId: (sid, pid) => {
              setSpaceId(sid);
              setProjectId(pid);
              autosave.markDirty({ spaceId: sid, projectId: pid });
            },
            setDeadlineAt: (v) => {
              setDeadlineAt(v);
              autosave.markDirty({ deadlineAt: v });
            },
            setDeadlineAllDay: (v) => {
              setDeadlineAllDay(v);
              autosave.markDirty({ deadlineAllDay: v });
            },
            setRemindersMode: (m) => {
              setRemindersMode(m);
              autosave.markDirty({ remindersMode: m });
            },
            setReminders: (r) => {
              setReminders(r);
              autosave.markDirty({ reminders: r });
            },
          }}
          inheritedRules={inherited}
          inheritedSource={project?.name ?? space?.name ?? ''}
          onSchedule={applySchedule}
        />
      )}
      {tab === 'notes' && (
        <NotesTab
          task={task}
          notesMd={notesMd}
          setNotesMd={(v) => {
            setNotesMd(v);
            autosave.markDirty({ notesMd: v });
          }}
          templateValues={templateValues}
          setTemplateValues={(v) => {
            setTemplateValues(v);
            autosave.markDirty({ templateValues: v });
          }}
        />
      )}
      {tab === 'timeLog' && (
        <TimeLog taskId={task.id} entries={detail?.timeEntries ?? []} tz={tz} now={now} defaultDate={task.startAt != null ? localDate(task.startAt, tz) : undefined} />
      )}
      {tab === 'activity' && <ActivityTimeline activity={detail?.activity ?? []} tz={tz} now={now} />}
    </Drawer>
  );
}

// ---- new-task editor ('new' mode; quick-add "Open full editor") --------

function NewTaskDrawer({ onClose }: { onClose?: () => void }) {
  const { t } = useTranslation('drawer');
  const close = onClose ?? (() => useUi.getState().closeDrawer());
  const draft = useDrawerFeature((s) => s.newTaskDraft);
  const { data: spaces = [] } = useSpaces();
  const { data: me } = useMe();
  const create = useAction(createTaskAction);
  const tz: TimeZone = me?.settings.timezone ?? 'UTC';

  const initialStart = draft?.startAt ?? null;
  const initialEnd = draft?.endAt ?? null;
  const draftDeadline = draft?.deadlineAt ?? null;
  const draftSpaceId = draft?.spaceId ?? '';
  const draftEstimate = draft?.estimateMin ?? 60;
  const draftPriority = draft?.priority ?? 3;
  const defaultSpaceId =
    draft?.spaceId ||
    me?.settings.lastUsedSpaceId ||
    spaces.find((s) => s.visible && s.archivedAt == null)?.id ||
    spaces.find((s) => s.archivedAt == null)?.id ||
    '';

  const [title, setTitle] = useState(draft?.title ?? '');
  const [date, setDate] = useState<LocalDate>(() => (initialStart != null ? localDate(initialStart, tz) : todayIn(tz)));
  const [start, setStart] = useState<LocalTime>(() => (initialStart != null ? localTime(initialStart, tz) : '09:00'));
  const [end, setEnd] = useState<LocalTime>(() => (initialEnd != null ? localTime(initialEnd, tz) : '10:00'));
  const [hasSchedule, setHasSchedule] = useState(initialStart != null);
  const [estimateMin, setEstimateMin] = useState(draftEstimate);
  const [deadlineAt, setDeadlineAt] = useState<number | null>(draftDeadline);
  const [notesMd, setNotesMd] = useState('');
  const [spaceId, setSpaceId] = useState(draftSpaceId || defaultSpaceId);
  const [projectId, setProjectId] = useState<string | null>(draft?.projectId ?? null);

  // Spaces/settings arrive async — backfill the default space afterwards.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!spaceId && defaultSpaceId) setSpaceId(defaultSpaceId);
  }, [spaceId, defaultSpaceId]);

  const effectiveSpaceId = spaceId || defaultSpaceId;
  const canCreate = title.trim().length > 0 && effectiveSpaceId !== '';

  const handleCreate = (): void => {
    const body: TaskDraft & { id: string } = {
      id: newId(),
      spaceId: effectiveSpaceId,
      title: title.trim() || t('header.titlePlaceholder'),
      estimateMin,
      priority: draftPriority,
    };
    if (projectId) body.projectId = projectId;
    if (hasSchedule) {
      const startAt = toInstant(date, start, tz);
      let endAt = toInstant(date, end, tz);
      if (endAt <= startAt) endAt = startAt + 30 * 60000;
      body.startAt = startAt;
      body.endAt = endAt;
    }
    if (deadlineAt != null) {
      body.deadlineAt = deadlineAt;
      body.deadlineAllDay = true;
    }
    if (notesMd.trim()) body.notesMd = notesMd;
    create.run({ body });
    close();
  };

  return (
    <Drawer
      open
      onClose={close}
      header={
        <div className="dr-header">
          <div className="dr-header__row">
            <span className="dr-new-check" aria-hidden="true">
              <Icon name="check" />
            </span>
            <input
              className="drawer__title dr-title"
              value={title}
              placeholder={t('header.titlePlaceholder')}
              aria-label={t('header.taskIconLabel')}
              onChange={(e) => setTitle(e.target.value)}
              /* eslint-disable-next-line jsx-a11y/no-autofocus -- new-item drawer focuses the title */
              autoFocus
            />
          </div>
          <div className="dr-status">
            <span>{t('header.newTask')}</span>
          </div>
        </div>
      }
    >
      <div className="dr-prop">
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.space')}</span>
          <span className="dr-prop__value">
            <SpaceSelect spaces={spaces} spaceId={spaceId} projectId={projectId} onChange={(sid, pid) => { setSpaceId(sid); setProjectId(pid); }} />
          </span>
        </div>
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.when')}</span>
          <span className="dr-prop__value">
            {!hasSchedule ? (
              <>
                <span className="text-3">{t('status.unscheduled')}</span>
                <Button variant="secondary" size="sm" onClick={() => setHasSchedule(true)}>
                  {t('details.schedule')}
                </Button>
              </>
            ) : (
              <div className="dr-schedule-edit">
                <span className="dr-inline">
                  <DateInput value={date} onChange={setDate} />
                  <IconButton icon="x" size="sm" label={t('header.unschedule')} onClick={() => setHasSchedule(false)} />
                </span>
                <span className="dr-inline">
                  <TimeInput value={start} onChange={setStart} style={{ width: 68 }} />
                  <span className="text-3">–</span>
                  <TimeInput value={end} onChange={setEnd} style={{ width: 68 }} />
                </span>
              </div>
            )}
          </span>
        </div>
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.estimate')}</span>
          <span className="dr-prop__value">
            <EstimateSelect value={estimateMin} onChange={setEstimateMin} />
          </span>
        </div>
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.deadline')}</span>
          <span className="dr-prop__value">
            {deadlineAt != null ? (
              <>
                <DateInput
                  value={deadlineDate(deadlineAt, tz)}
                  onChange={(d) => setDeadlineAt(deadlineInstant(d, tz))}
                />
                <IconButton icon="x" size="sm" label={t('details.clearDeadline')} onClick={() => setDeadlineAt(null)} />
              </>
            ) : (
              <>
                <span className="text-3">{t('common.none')}</span>
                <Button variant="secondary" size="sm" onClick={() => setDeadlineAt(deadlineInstant(todayIn(tz), tz))}>
                  {t('details.addDeadline')}
                </Button>
              </>
            )}
          </span>
        </div>
      </div>
      <div className="dr-sep" />
      <MarkdownEditor value={notesMd} onChange={setNotesMd} placeholder={t('notes.placeholder')} />
      <div className="dr-footer">
        <div style={{ flex: 1 }} />
        <Button variant="primary" disabled={!canCreate} onClick={handleCreate}>
          {t('common.create')}
        </Button>
      </div>
    </Drawer>
  );
}

// ---- header ---------------------------------------------------------------

function TaskHeader({
  task,
  tz,
  saveStatus,
  title,
  onTitleChange,
  onClose,
}: {
  task: TaskDTO;
  tz: TimeZone;
  saveStatus: string;
  title: string;
  onTitleChange: (v: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('drawer');
  const timerStart = useAction(startTimerAction);
  const timerStop = useAction(stopTimerAction);
  const duplicate = useAction(duplicateTaskAction);
  const unschedule = useAction(unscheduleTaskAction);
  const deleteTask = useAction(deleteTaskAction);
  const deleteRoutine = useAction(deleteRoutineAction);
  const [menuOpen, setMenuOpen] = useState(false);
  const toasts = useToasts.getState();

  function onDelete(): void {
    setMenuOpen(false);
    if (task.routineId != null && task.occurrenceDate != null) {
      openScopeDialog({
        title: t('scope.deleteOccurrence'),
        itemLabel: occurrenceLabel(task, tz),
        variant: 'delete',
        onApply: (scope) => {
          if (scope === 'all' && task.routineId != null) {
            deleteRoutine.run({ params: { id: task.routineId } });
          } else {
            deleteTask.run({ params: { id: task.id }, query: { scope }, snapshot: task });
            toasts.show({ variant: 'default', message: t('toast.taskDeleted'), duration: 8000, actions: [{ label: t('toast.undo'), onClick: () => void undoLast() }] });
          }
          onClose();
        },
      });
      return;
    }
    deleteTask.run({ params: { id: task.id }, snapshot: task });
    toasts.show({ variant: 'default', message: t('toast.taskDeleted'), duration: 8000, actions: [{ label: t('toast.undo'), onClick: () => void undoLast() }] });
    onClose();
  }

  return (
    <div className="dr-header">
      <div className="dr-header__row">
        <Checkbox
          checked={task.status === 'done'}
          onChange={() => {
            if (task.status === 'done' || task.status === 'skipped') {
              reopenTaskWithUndo(task.id, task);
            } else {
              void openCompletionGuarded(task.id);
            }
          }}
          label={t('header.taskIconLabel')}
        />
        <input
          className="drawer__title dr-title"
          value={title}
          aria-label={t('header.taskIconLabel')}
          onChange={(e) => onTitleChange(e.target.value)}
        />
        <div className="dr-actions">
          {task.status !== 'done' && task.status !== 'skipped' && (
            <>
              {task.timerRunning ? (
                <IconButton icon="square" size="sm" label={t('header.stopTimer')} onClick={() => timerStop.run({ params: {}, body: { notDone: true } })} />
              ) : (
                <IconButton icon="play" size="sm" label={t('header.startTimer')} onClick={() => timerStart.run({ params: {}, body: { taskId: task.id } })} />
              )}
              <IconButton icon="sparkles" size="sm" label={t('header.suggest')} onClick={() => void openSuggestGuarded(task.id)} />
            </>
          )}
          <Popover
            open={menuOpen}
            onOpenChange={setMenuOpen}
            placement="bottom-end"
            trigger={
              <IconButton icon="more-horizontal" size="sm" label={t('common.more')} onClick={() => setMenuOpen(true)} />
            }
            content={
              <div className="menu" role="menu">
                <button
                  className="menu__item"
                  role="menuitem"
                  onClick={() => {
                    duplicate.run({ params: { id: task.id }, body: { baseVersion: task.version } });
                    toasts.show({ variant: 'default', message: t('toast.duplicated'), duration: 6000 });
                    setMenuOpen(false);
                  }}
                >
                  <Icon name="copy" />
                  <span className="menu__label">{t('header.duplicate')}</span>
                </button>
                {task.status === 'scheduled' && (
                  <button
                    className="menu__item"
                    role="menuitem"
                    onClick={() => {
                      unschedule.run({ params: { id: task.id }, body: { baseVersion: task.version } });
                      setMenuOpen(false);
                    }}
                  >
                    <Icon name="calendar" />
                    <span className="menu__label">{t('header.unschedule')}</span>
                  </button>
                )}
                <SkipMenuItem task={task} onClose={() => setMenuOpen(false)} />
                <div className="menu__sep" />
                <button className="menu__item menu__item--danger" role="menuitem" onClick={onDelete}>
                  <Icon name="trash" />
                  <span className="menu__label">{t('header.delete')}</span>
                </button>
              </div>
            }
          />
        </div>
      </div>
      <div className="dr-status">
        <span>{statusLine(task, tz, (k, o) => String(t(k, o as Record<string, unknown>)))}</span>
        <span className="dr-save">{saveStatus}</span>
      </div>
    </div>
  );
}

function SkipMenuItem({ task, onClose }: { task: TaskDTO; onClose: () => void }) {
  const { t } = useTranslation('drawer');
  const skip = useAction(skipTaskAction);
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      placement="right-start"
      trigger={
        <button className="menu__item" role="menuitem" onClick={() => setOpen(true)}>
          <Icon name="skip-forward" />
          <span className="menu__label">{t('header.skip')}</span>
        </button>
      }
      content={
        <div className="chiprow" style={{ maxWidth: 220, flexWrap: 'wrap' }}>
          {(['no_time', 'deprioritized', 'forgot', 'not_needed'] as const).map((reason) => (
            <button
              key={reason}
              className="chip chip--select"
              onClick={() => {
                skip.run({ params: { id: task.id }, body: { reason, baseVersion: task.version } });
                setOpen(false);
                onClose();
              }}
            >
              {t(`reasons.${reason}`)}
            </button>
          ))}
        </div>
      }
    />
  );
}

function SkipButton({ task, label, warn }: { task: TaskDTO; label: string; warn?: boolean }) {
  const skip = useAction(skipTaskAction);
  return (
    <Button
      variant="ghost"
      size="sm"
      style={warn ? { color: 'var(--warning)' } : undefined}
      onClick={() => skip.run({ params: { id: task.id }, body: { reason: 'no_time', baseVersion: task.version } })}
    >
      {label}
    </Button>
  );
}

// ---- details tab ----------------------------------------------------------

interface DetailsSetters {
  estimateMin: (v: number) => void;
  priority: (v: Priority) => void;
  setSpaceId: (spaceId: string, projectId: string | null) => void;
  setDeadlineAt: (v: number | null) => void;
  setDeadlineAllDay: (v: boolean) => void;
  setRemindersMode: (m: 'inherit' | 'custom' | 'none') => void;
  setReminders: (r: ReminderRule[]) => void;
}

function DetailsTab({
  task,
  spaces,
  tz,
  now,
  draft,
  setters,
  inheritedRules,
  inheritedSource,
  onSchedule,
}: {
  task: TaskDTO;
  spaces: SpaceDTO[];
  tz: TimeZone;
  now: number;
  draft: {
    estimateMin: number;
    priority: Priority;
    spaceId: string;
    projectId: string | null;
    deadlineAt: number | null;
    deadlineAllDay: boolean;
    remindersMode: 'inherit' | 'custom' | 'none';
    reminders: ReminderRule[];
  };
  setters: DetailsSetters;
  inheritedRules: ReminderRule[];
  inheritedSource: string;
  onSchedule: (startAt: number, endAt: number) => void;
}) {
  const { t } = useTranslation('drawer');
  return (
    <div>
      {task.completion != null && <CompletionCard task={task} tz={tz} now={now} />}
      <div className="dr-prop" style={{ marginTop: task.completion != null ? 12 : 0 }}>
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.space')}</span>
          <span className="dr-prop__value">
            <SpaceSelect spaces={spaces} spaceId={draft.spaceId} projectId={draft.projectId} onChange={setters.setSpaceId} />
          </span>
        </div>
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.when')}</span>
          <WhenRow task={task} tz={tz} onSchedule={onSchedule} />
        </div>
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.estimate')}</span>
          <span className="dr-prop__value">
            <EstimateSelect value={draft.estimateMin} onChange={setters.estimateMin} />
          </span>
        </div>
        <div className="dr-prop__row">
          <span className="dr-prop__label">{t('details.deadline')}</span>
          <span className="dr-prop__value">
            {draft.deadlineAt != null ? (
              <>
                <DateInput
                  value={deadlineDate(draft.deadlineAt, tz)}
                  onChange={(date) => {
                    setters.setDeadlineAt(deadlineInstant(date, tz));
                    setters.setDeadlineAllDay(true);
                  }}
                />
                <IconButton icon="x" size="sm" label={t('details.clearDeadline')} onClick={() => setters.setDeadlineAt(null)} />
              </>
            ) : (
              <>
                <span className="text-3">{t('common.none')}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setters.setDeadlineAt(deadlineInstant(todayIn(tz), tz));
                    setters.setDeadlineAllDay(true);
                  }}
                >
                  {t('details.addDeadline')}
                </Button>
              </>
            )}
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
              value={String(draft.priority)}
              onChange={(v) => setters.priority(Number(v) as Priority)}
            />
          </span>
        </div>
        <div className="dr-prop__row dr-prop__row--top">
          <span className="dr-prop__label" style={{ marginTop: 3 }}>
            {t('details.reminders')}
          </span>
          <RemindersEditor
            mode={draft.remindersMode}
            rules={draft.reminders}
            onChange={(m, r) => {
              if (m === 'custom') {
                setters.setRemindersMode('custom');
                setters.setReminders(r);
              } else {
                setters.setRemindersMode(m);
              }
            }}
            inheritSourceName={inheritedSource}
            inheritRules={inheritedRules}
            inheritEmptyLabel={t('reminders.noDefault')}
          />
        </div>
      </div>
    </div>
  );
}

function WhenRow({ task, tz, onSchedule }: { task: TaskDTO; tz: TimeZone; onSchedule: (startAt: number, endAt: number) => void }) {
  const { t } = useTranslation('drawer');
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState<LocalDate>(() => (task.startAt != null ? localDate(task.startAt, tz) : todayIn(tz)));
  const [start, setStart] = useState<LocalTime>(() => (task.startAt != null ? localTime(task.startAt, tz) : '09:00'));
  const [end, setEnd] = useState<LocalTime>(() => (task.endAt != null ? localTime(task.endAt, tz) : '10:00'));

  if (editing) {
    return (
      <div className="dr-schedule-edit">
        <span className="dr-inline">
          <DateInput value={date} onChange={setDate} />
        </span>
        <span className="dr-inline">
          <TimeInput value={start} onChange={setStart} style={{ width: 68 }} />
          <span className="text-3">–</span>
          <TimeInput value={end} onChange={setEnd} style={{ width: 68 }} />
        </span>
        <span className="dr-inline">
          <Button size="sm" onClick={() => { onSchedule(toInstant(date, start, tz), toInstant(date, end, tz)); setEditing(false); }}>
            {t('common.apply')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
            {t('common.cancel')}
          </Button>
        </span>
      </div>
    );
  }

  if (task.startAt != null) {
    return (
      <div className="dr-when">
        <span className="text-2">
          {formatDayLabel(localDate(task.startAt, tz))} · {formatRange(task.startAt, task.endAt ?? task.startAt, tz)}
        </span>
        {task.status !== 'done' && task.status !== 'skipped' && (
          <span className="dr-when__btns">
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              {t('details.change')}
            </Button>
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="dr-when">
      <span className="text-2">{t('status.unscheduled')}</span>
      <span className="dr-when__btns">
        <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
          {t('details.schedule')}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => void openSuggestGuarded(task.id)}>
          <Icon name="sparkles" />
          {t('header.suggest')}
        </Button>
      </span>
    </div>
  );
}

// ---- notes tab ------------------------------------------------------------

function NotesTab({
  task,
  notesMd,
  setNotesMd,
  templateValues,
  setTemplateValues,
}: {
  task: TaskDTO;
  notesMd: string;
  setNotesMd: (v: string) => void;
  templateValues: Record<string, unknown>;
  setTemplateValues: (v: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation('drawer');
  const { data: routines = [] } = useQuery({
    queryKey: queryKeys.routines(),
    queryFn: () => api(listRoutines, {}).then((r) => r.data),
  });
  const routine = task.routineId != null ? routines.find((r) => r.id === task.routineId) : undefined;
  return (
    <div>
      <TemplateFields fields={routine?.noteTemplate ?? []} values={templateValues} onChange={setTemplateValues} />
      <MarkdownEditor value={notesMd} onChange={setNotesMd} placeholder={t('notes.placeholder')} />
      <div className="dr-sep" />
      <p className="fs-12 text-3">{t('notes.markdownHint')}</p>
    </div>
  );
}

// ---- routine occurrence banner --------------------------------------------

function RoutineBanner({ routineId }: { routineId: string }) {
  const { t } = useTranslation('drawer');
  const { data: routines = [] } = useQuery({
    queryKey: queryKeys.routines(),
    queryFn: () => api(listRoutines, {}).then((r) => r.data),
  });
  const routine = routines.find((r) => r.id === routineId);
  return (
    <div className="banner banner--info" style={{ margin: '0 0 10px', alignItems: 'center' }}>
      <Icon name="repeat" />
      <span className="banner__body" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span>{t('occurrence.banner', { title: routine?.title ?? '' })}</span>
        <Button variant="ghost" size="sm" style={{ color: 'var(--accent)', flex: 'none' }} onClick={() => openRoutineDrawer(routineId)}>
          {t('occurrence.editRoutine')} ›
        </Button>
      </span>
    </div>
  );
}

// ---- skeleton -------------------------------------------------------------

function TaskDrawerSkeleton({
  onClose = () => useUi.getState().closeDrawer(),
}: {
  onClose?: () => void;
}) {
  return (
    <Drawer
      open
      onClose={onClose}
      header={
        <div className="dr-header">
          <div className="dr-header__row">
            <span className="skeleton" style={{ width: 16, height: 16, borderRadius: 4, flex: 'none' }} />
            <span className="skeleton" style={{ width: 170, height: 18 }} />
            <div className="dr-actions">
              <span className="skeleton" style={{ width: 28, height: 28, borderRadius: 6 }} />
              <span className="skeleton" style={{ width: 28, height: 28, borderRadius: 6 }} />
            </div>
          </div>
          <div className="dr-status">
            <span className="skeleton" style={{ width: 140, height: 12, borderRadius: 3 }} />
          </div>
        </div>
      }
    >
      <div className="dr-sk">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="skeleton" style={{ height: 36, width: i === 5 ? '70%' : '100%' }} />
        ))}
      </div>
    </Drawer>
  );
}

// ---- helpers --------------------------------------------------------------

export function statusLine(task: TaskDTO, tz: TimeZone, t: (k: string, o?: object) => string): string {
  switch (task.status) {
    case 'done': {
      const c = task.completion;
      if (!c) return t('status.done');
      const span =
        c.startedAt != null && c.finishedAt != null
          ? `${formatTime(c.startedAt, tz)}–${formatTime(c.finishedAt, tz)}`
          : '';
      const dev = completionDeviationLabel(task);
      return `${t('status.done')} · ${span} · ${formatDuration(c.durationMin)}${dev}`;
    }
    case 'skipped':
      return `${t('status.skipped')} · ${task.completion?.reflectionReason ? t(`reasons.${task.completion.reflectionReason}`) : ''}`;
    case 'in_progress':
      return task.startAt != null
        ? `${t('status.inProgress')} · ${formatDayLabel(localDate(task.startAt, tz))} ${formatRange(task.startAt, task.endAt ?? task.startAt, tz)}`
        : t('status.inProgress');
    case 'scheduled':
      return task.startAt != null
        ? `${t('status.scheduled')} · ${formatDayLabel(localDate(task.startAt, tz))} ${formatRange(task.startAt, task.endAt ?? task.startAt, tz)}`
        : t('status.scheduled');
    default:
      return task.deadlineAt != null
        ? `${t('status.unscheduled')} · ${t('status.due', { day: formatDayLabel(deadlineDate(task.deadlineAt, tz)) })}`
        : t('status.unscheduled');
  }
}

function missedWhen(task: TaskDTO, tz: TimeZone): string {
  const at = task.missedAt ?? task.startAt;
  if (at == null) return '';
  return `${formatDayLabel(localDate(at, tz))} ${formatTime(at, tz)}`;
}

function occurrenceLabel(task: TaskDTO, tz: TimeZone): string {
  const when = task.startAt != null ? formatRange(task.startAt, task.endAt ?? task.startAt, tz) : task.occurrenceDate ?? '';
  return `${task.title} · ${when}`;
}

function localDate(t: number, tz: TimeZone): LocalDate {
  return Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
}

function localTime(t: number, tz: TimeZone): LocalTime {
  const z = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz);
  return `${String(z.hour).padStart(2, '0')}:${String(z.minute).padStart(2, '0')}` as LocalTime;
}

function toInstant(date: LocalDate, time: LocalTime, tz: TimeZone): number {
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Temporal.ZonedDateTime.from({ timeZone: tz, year: y, month: m, day: d, hour: hh, minute: mm }).epochMilliseconds;
}

function todayIn(tz: TimeZone): LocalDate {
  return Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
}

function deadlineDate(t: number, tz: TimeZone): LocalDate {
  return localDate(t, tz);
}

/** Date-only deadline resolves to 23:59 of that date in the user's TZ. */
function deadlineInstant(date: LocalDate, tz: TimeZone): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Temporal.ZonedDateTime.from({ timeZone: tz, year: y, month: m, day: d, hour: 23, minute: 59 }).epochMilliseconds;
}

export { plannedMinutes };
