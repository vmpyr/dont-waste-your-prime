// Completion form body — shared by the desktop popover and the mobile sheet.
// Owns the form state, submit/skip mutations, undo+toast, Esc-discard confirm.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  DEFAULT_SETTINGS,
  getRoutine,
  EARLY_REASONS,
  LATE_REASONS,
  type BoundarySettings,
  type LocalDate,
  type ReflectionReason,
  type SkipReason,
  type TaskDTO,
  type TemplateField,
  type TimeEntryDTO,
} from '@prime/contracts';
import { formatDayLabel, formatDuration, formatRange, formatTime } from '@prime/core/format';
import { resolveTimeInUserDay, toLocal, userDayOf } from '@prime/core/time';
import {
  Button,
  Checkbox,
  DurationInput,
  Icon,
  IconButton,
  Input,
  Select,
  SpaceChip,
  Textarea,
  TimeInput,
} from '../../ui/index.ts';
import { useAction } from '../../api/actions.ts';
import { completeTaskAction, skipTaskAction, reopenTaskAction } from '../../api/optimistic/tasks.ts';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useMe, useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { useToasts } from '../../state/toasts.ts';
import { useUndo, undoLast } from '../../state/undo.ts';
import { runAction } from './runAction.ts';
import { useCompletionForm } from './useCompletionForm.ts';

const SKIP_REASONS: SkipReason[] = ['no_time', 'deprioritized', 'forgot', 'not_needed'];

interface CompletionBodyProps {
  task: TaskDTO;
  timeEntries: TimeEntryDTO[];
  fromTimer?: boolean;
  initialMode?: 'complete' | 'skip';
  onClose: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  discardPromptTick?: number;
}

export function CompletionBody({
  task,
  timeEntries,
  fromTimer,
  initialMode = 'complete',
  onClose,
  onDirtyChange,
  discardPromptTick = 0,
}: CompletionBodyProps) {
  const { t } = useTranslation('completion');
  const { data: meData } = useMe();
  const { data: spaces } = useSpaces();
  const form = useCompletionForm(task, timeEntries, { fromTimer });
  const complete = useAction(completeTaskAction);
  const skip = useAction(skipTaskAction);
  const now = useNow(30_000);

  const [mode, setMode] = useState<'complete' | 'skip'>(initialMode);
  const [skipReason, setSkipReason] = useState<SkipReason | null>(null);
  const [skipText, setSkipText] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const tz = meData?.settings.timezone ?? 'UTC';
  const boundaries = meData?.settings.dayBoundaries ?? DEFAULT_SETTINGS.dayBoundaries;
  const anchor = task.startAt ?? task.endAt ?? form.finishedAt;
  const userDay = userDayOf(anchor, boundaries, tz);

  const space = spaces?.find((sp) => sp.id === task.spaceId);
  const project = space?.projects.find((p) => p.id === task.projectId) ?? null;

  const { data: routine } = useQuery({
    queryKey: queryKeys.routine(task.routineId ?? ''),
    queryFn: () => api(getRoutine, { params: { id: task.routineId as string } }).then((r) => r.data),
    enabled: task.routineId != null,
  });

  const pushUndo = (label: string) => {
    useUndo.getState().push({ label, inverse: () => runAction(reopenTaskAction, { params: { id: task.id }, body: {} }) });
  };

  const submit = () => {
    if (form.invalidRange) return;
    complete.run({
      params: { id: task.id },
      body: {
        finishedAt: form.finishedAt,
        startedAt: form.startedAt,
        notesMd: form.notesMd,
        templateValues: form.templateValues,
        // A reason picked for a mode is only sent while its section is visible.
        ...(form.reflectionKind && form.reflectionReason ? { reflectionReason: form.reflectionReason } : {}),
        ...(form.reflectionText ? { reflectionText: form.reflectionText } : {}),
      },
    });
    pushUndo(t('undo'));
    useToasts.getState().show({
      variant: 'success',
      message: t('doneToast', { title: task.title }),
      duration: 8000,
      actions: [{ label: t('undo'), onClick: () => void undoLast() }],
    });
    onClose();
  };

  const submitSkip = () => {
    if (!skipReason) return;
    skip.run({ params: { id: task.id }, body: { reason: skipReason, text: skipText || undefined } });
    pushUndo(t('undo'));
    useToasts.getState().show({
      variant: 'success',
      message: t('skippedToast', { title: task.title }),
      duration: 8000,
      actions: [{ label: t('undo'), onClick: () => void undoLast() }],
    });
    onClose();
  };

  // Esc: confirm when dirty, else close.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (form.dirty && !confirmOpen) setConfirmOpen(true);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [form.dirty, confirmOpen, onClose]);

  useEffect(() => {
    onDirtyChange?.(form.dirty);
  }, [form.dirty, onDirtyChange]);

  // Outside-click on a dirty form: show the discard confirmation bar.
  const handledPromptTick = useRef(0);
  useEffect(() => {
    if (!discardPromptTick || discardPromptTick === handledPromptTick.current) return;
    handledPromptTick.current = discardPromptTick;
    if (form.dirty && !confirmOpen) setConfirmOpen(true); // eslint-disable-line react-hooks/set-state-in-effect
    else if (!form.dirty) onClose();
  }, [discardPromptTick, form.dirty, confirmOpen, onClose]);

  const latePrefill = task.endAt != null && form.finishedAt === task.endAt && form.finishedMode === 'sched';
  const completedAhead = task.startAt != null && form.finishedAt < task.startAt;

  const plannedLabel = t('planned', {
    range:
      task.startAt != null && task.endAt != null
        ? formatRange(task.startAt, task.endAt, tz)
        : formatDayLabel(toLocal(form.finishedAt, tz).date),
    duration: formatDuration(task.estimateMin),
  });

  return (
    <div className="cp-pop" data-testid="completion-body">
      <div className="cp-head">
        {space && (
          <SpaceChip color={space.color} projectColor={project?.color ?? null} name={space.name} project={project?.name ?? null} />
        )}
        <IconButton icon="x" size="sm" label={t('close')} onClick={onClose} />
      </div>

      <div>
        <p className="cp-title">
          {form.isUnscheduled && !task.routineId
            ? t('logAsDone')
          : mode === 'skip'
              ? t('skipTitle', { title: task.title })
            : task.title}
        </p>
        {form.isUnscheduled && !task.routineId ? (
          <span className="cp-preview">
            <Icon name="calendar" />
            {t('willBePlaced', {
              range: formatRange(form.finishedAt - form.duration * 60000, form.finishedAt, tz),
            })}
          </span>
        ): (
          <span className="cp-planned">{plannedLabel}</span>
        )}
      </div>

      {latePrefill && mode === 'complete' && (
        <div className="cp-info">
          <Icon name="info" />
          <span>{t('latePrefillHint')}</span>
        </div>
      )}
      {completedAhead && mode === 'complete' && !latePrefill && (
        <div className="cp-info">
          <Icon name="info" />
          <span>{t('aheadOfPlan')}</span>
        </div>
      )}

      {mode === 'complete' ? (
        <CompleteFields
          task={task}
          form={form}
          tz={tz}
          boundaries={boundaries}
          userDay={userDay}
          now={now}
          templateFields={routine?.noteTemplate ?? []}
          onSubmit={submit}
        />
      ): (
        <SkipFields reason={skipReason} onReason={setSkipReason} text={skipText} onText={setSkipText} />
      )}

      {confirmOpen && (
        <div className="cp-confirm">
          <span className="cp-confirm__msg">{t('discardNote')}</span>
          <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
            {t('keepEditing')}
          </Button>
          <Button variant="danger-ghost" size="sm" onClick={onClose}>
            {t('discard')}
          </Button>
        </div>
      )}

      {mode === 'complete' ? (
        <div className="cp-footer">
          <Button variant="ghost" onClick={() => setMode('skip')}>
            {t('skip')}
          </Button>
          <span className="cp-footer__hint">
            <span className="kbd">{t('enter')}</span> {t('doneHint')}
          </span>
          <Button variant="primary" disabled={form.invalidRange} onClick={submit}>
            {t('done')} <span className="kbd">{t('enter')}</span>
          </Button>
        </div>
      ): (
        <div className="cp-footer">
          <Button variant="ghost" onClick={() => setMode('complete')}>
            {t('back')}
          </Button>
          <span style={{ flex: 1 }} />
          <Button variant="primary" disabled={skipReason == null} onClick={submitSkip}>
            {t('skipTask')}
          </Button>
        </div>
      )}
    </div>
  );
}

// ---- Complete mode: timing rows, reflection chips, notes/template ----

function CompleteFields({
  task,
  form,
  tz,
  boundaries,
  userDay,
  now,
  templateFields,
  onSubmit,
}: {
  task: TaskDTO;
  form: ReturnType<typeof useCompletionForm>;
  tz: string;
  boundaries: BoundarySettings;
  userDay: LocalDate;
  now: number;
  templateFields: TemplateField[];
  onSubmit: () => void;
}) {
  const { t } = useTranslation('completion');

  const diff = form.diffMin >= 0 ? `+${form.diffMin}${t('minUnit')}`: `−${Math.abs(form.diffMin)}${t('minUnit')}`;
  const pct = form.deviationPct >= 0 ? `+${form.deviationPct}%`: `−${Math.abs(form.deviationPct)}%`;

  const onTimeChange = (setter: (t: number) => void) => (value: string) => {
    if (!/^\d{2}:\d{2}$/.test(value)) return;
    setter(resolveTimeInUserDay(userDay, value, boundaries, tz));
  };

  return (
    <>
      <div className="cp-timing">
        <div className="cp-field">
          <span className="cp-field__label">{t('finished')}</span>
          <div className="cp-chips">
            <button
              type="button"
              className={['cp-chip', form.finishedMode === 'now' && 'is-sel'].filter(Boolean).join(' ')}
              aria-pressed={form.finishedMode === 'now'}
              onClick={() => form.setFinishedMode('now')}
            >
              {t('now', { time: formatTime(now, tz) })}
            </button>
            {!form.isUnscheduled && task.endAt != null && (
              <button
                type="button"
                className={['cp-chip', form.finishedMode === 'sched' && 'is-sel'].filter(Boolean).join(' ')}
                aria-pressed={form.finishedMode === 'sched'}
                onClick={() => form.setFinishedMode('sched')}
              >
                {t('schedEnd', { time: formatTime(task.endAt, tz) })}
              </button>
            )}
            <button
              type="button"
              className={['cp-chip', form.finishedMode === 'custom' && 'is-sel'].filter(Boolean).join(' ')}
              aria-pressed={form.finishedMode === 'custom'}
              onClick={() => form.setFinishedMode('custom')}
            >
              {t('custom')}
            </button>
          </div>
          {form.finishedMode === 'custom' && (
            <div className="cp-row">
              <div className="cp-row__main">
                <TimeInputField value={formatTime(form.finishedAt, tz)} onChange={onTimeChange(form.setCustomFinishedAt)} />
              </div>
            </div>
          )}
        </div>

        {!form.isUnscheduled && (
          <div className="cp-row">
            <span className="cp-row__label">{t('started')}</span>
            <div className="cp-row__main">
              <TimeInputField value={formatTime(form.startedAt, tz)} onChange={onTimeChange(form.setStartedAt)} />
              {form.fromTimer && <span className="cp-from-timer">{t('fromTimer')}</span>}
            </div>
          </div>
        )}

        {form.invalidRange && (
          <span className="cp-error" role="alert">
            {t('invalidTimeRange')}
          </span>
        )}

        <div className="cp-row">
          <span className="cp-row__label">{t('duration')}</span>
          <div className="cp-row__main">
            <DurationInput className="input cp-dur" value={form.duration} onChange={form.setDuration} />
            {!form.isUnscheduled ? (
              <span className={['cp-delta', Math.abs(form.deviationPct) > 25 && 'cp-delta--warn'].filter(Boolean).join(' ')}>
                {t('delta', { diff, pct })}
              </span>
            ): (
              <span className="cp-estimate">{t('estimate')}</span>
            )}
          </div>
        </div>
      </div>

      {form.reflectionKind && (
        <div className="cp-field">
          <span className="cp-field__label">
            {form.reflectionKind === 'early' ? t('whyShorter'): t('whyLonger')}
          </span>
          <div className="cp-chips">
            {(form.reflectionKind === 'early' ? EARLY_REASONS: LATE_REASONS).map((r) => (
              <button
                key={r}
                type="button"
                className={['cp-chip', form.reflectionReason === r && 'is-sel'].filter(Boolean).join(' ')}
                aria-pressed={form.reflectionReason === r}
                onClick={() => form.setReflectionReason(form.reflectionReason === r ? null: (r as ReflectionReason))}
              >
                {t(`reason.${r}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="cp-notes">
        <TemplateFields fields={templateFields} values={form.templateValues} onChange={form.setTemplateValue} />
        <span className="cp-field__label">{t('notes')}</span>
        <Textarea
          className="textarea cp-textarea cp-textarea--focus"
          placeholder={t('notesPlaceholder')}
          value={form.notesMd}
          /* eslint-disable-next-line jsx-a11y/no-autofocus -- autofocuses the notes field */
          autoFocus
          onChange={(e) => form.setNotesMd(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSubmit();
            }
          }}
        />
        <span className="cp-md-hint">{t('markdown')}</span>
      </div>
    </>
  );
}

// ---- Skip mode: reason chips + optional note ----

function SkipFields({
  reason,
  onReason,
  text,
  onText,
}: {
  reason: SkipReason | null;
  onReason: (r: SkipReason | null) => void;
  text: string;
  onText: (s: string) => void;
}) {
  const { t } = useTranslation('completion');
  return (
    <>
      <div className="cp-field">
        <span className="cp-field__label">{t('reasonRequired')}</span>
        <div className="cp-chips">
          {SKIP_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              className={['cp-chip', reason === r && 'is-sel'].filter(Boolean).join(' ')}
              aria-pressed={reason === r}
              onClick={() => onReason(reason === r ? null: r)}
            >
              {t(`skipReason.${r}`)}
            </button>
          ))}
        </div>
        <span className="cp-skip-hint">
          <Icon name="info" />
          {t('notNeededHint')}
        </span>
      </div>
      <div className="cp-notes">
        <span className="cp-field__label">{t('skipNote')}</span>
        <Textarea
          className="textarea cp-textarea"
          placeholder={t('skipNotePlaceholder')}
          value={text}
          onChange={(e) => onText(e.target.value)}
        />
      </div>
    </>
  );
}

// ---- Template fields (routine note template) ----

function TemplateFields({
  fields,
  values,
  onChange,
}: {
  fields: TemplateField[];
  values: Record<string, unknown>;
  onChange: (id: string, v: unknown) => void;
}) {
  if (fields.length === 0) return null;
  return (
    <>
      {fields.map((field) => (
        <TemplateFieldRow key={field.id} field={field} value={values[field.id]} onChange={(v) => onChange(field.id, v)} />
      ))}
    </>
  );
}

function TemplateFieldRow({
  field,
  value,
  onChange,
}: {
  field: TemplateField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const row = (children: ReactNode) => (
    <div className="cp-tfield">
      <span className="cp-tfield__label">{field.label}</span>
      {children}
    </div>
  );

  switch (field.type) {
    case 'text':
      return row(<Input value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />);
    case 'long_text':
      return row(<Textarea className="textarea" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />);
    case 'number':
      return row(
        <>
          <Input
            type="number"
            value={value == null ? '': String(value)}
            onChange={(e) => onChange(e.target.value === '' ? null: Number(e.target.value))}
          />
          {field.unit && <span className="cp-unit">{field.unit}</span>}
        </>,
      );
    case 'select':
      return row(
        <Select value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          <option value="" />
          {field.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>,
      );
    case 'multi_select': {
      const selected = Array.isArray(value) ? (value as string[]): [];
      return row(
        <div className="cp-chips">
          {field.options.map((o) => (
            <button
              key={o}
              type="button"
              className={['cp-chip', selected.includes(o) && 'is-sel'].filter(Boolean).join(' ')}
              aria-pressed={selected.includes(o)}
              onClick={() => onChange(selected.includes(o) ? selected.filter((s) => s !== o): [...selected, o])}
            >
              {o}
            </button>
          ))}
        </div>,
      );
    }
    case 'checkbox':
      return row(<Checkbox checked={Boolean(value)} onChange={onChange} label={field.label} />);
    case 'rating': {
      const rating = typeof value === 'number' ? value: 0;
      return row(
        <div className="cp-stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={['cp-star', n <= rating && 'is-on'].filter(Boolean).join(' ')}
              aria-label={`${field.label} ${n}`}
              onClick={() => onChange(n === rating ? 0: n)}
            >
              <Icon name="star" />
            </button>
          ))}
        </div>,
      );
    }
    case 'duration':
      return row(<DurationInput className="input" value={typeof value === 'number' ? value: 0} onChange={onChange} />);
  }
}

function TimeInputField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <TimeInput value={value} onChange={onChange} />;
}

// Kept for the component-level contract (unused export guard for lint).
export type { CompletionBodyProps };
