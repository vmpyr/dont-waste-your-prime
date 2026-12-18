// Time log tab: running + manual entries with inline add/edit/delete.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAction } from '../../api/actions.ts';
import { newId, type EpochMs, type LocalDate, type LocalTime, type TimeEntryDTO, type TimeZone } from '@prime/contracts';
import { formatDayLabel, formatDuration, formatTime } from '@prime/core/format';
import { Icon } from '../../icons/sprite.tsx';
import { Button, DateInput, IconButton, TimeInput } from '../../ui/index.ts';
import { useToasts } from '../../state/toasts.ts';
import { createTimeEntryAction, patchTimeEntryAction, deleteTimeEntryAction } from './actions.ts';

export interface TimeLogProps {
  taskId: string;
  entries: TimeEntryDTO[];
  tz: TimeZone;
  now: EpochMs;
  /** Prefill date for new entries (the task's scheduled day). */
  defaultDate?: LocalDate;
}

interface Draft {
  date: LocalDate;
  start: LocalTime;
  end: LocalTime;
}

function toInstant(date: LocalDate, time: LocalTime, tz: TimeZone): EpochMs {
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Temporal.ZonedDateTime.from({ timeZone: tz, year: y, month: m, day: d, hour: hh, minute: mm }).epochMilliseconds;
}

export function TimeLog({ taskId, entries, tz, now, defaultDate }: TimeLogProps) {
  const { t } = useTranslation('drawer');
  const createEntry = useAction(createTimeEntryAction);
  const patchEntry = useAction(patchTimeEntryAction);
  const deleteEntry = useAction(deleteTimeEntryAction);
  const toasts = useToasts.getState();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ date: defaultDate ?? todayIn(tz), start: '09:00', end: '10:00' });

  const total = useMemo(
    () =>
      entries.reduce((sum, e) => sum + (e.endAt != null ? Math.max(0, Math.round((e.endAt - e.startAt) / 60000)) : 0), 0),
    [entries],
  );

  function commitCreate(): void {
    const startAt = toInstant(draft.date, draft.start, tz);
    const endAt = toInstant(draft.date, draft.end, tz);
    if (endAt <= startAt) {
      toasts.show({ variant: 'danger', message: t('errors.endAfterStart'), duration: 6000 });
      return;
    }
    createEntry.run({ params: { id: taskId }, body: { id: newId(), startAt, endAt } });
    setAdding(false);
  }

  function commitEdit(entry: TimeEntryDTO): void {
    const startAt = toInstant(draft.date, draft.start, tz);
    const endAt = toInstant(draft.date, draft.end, tz);
    if (endAt <= startAt) {
      toasts.show({ variant: 'danger', message: t('errors.endAfterStart'), duration: 6000 });
      return;
    }
    patchEntry.run({ params: { id: entry.id }, body: { startAt, endAt }, taskId });
    setEditingId(null);
  }

  function startEdit(entry: TimeEntryDTO): void {
    setDraft({
      date: localDateOf(entry.startAt, tz),
      start: localTimeOf(entry.startAt, tz),
      end: entry.endAt != null ? localTimeOf(entry.endAt, tz) : localTimeOf(now, tz),
    });
    setEditingId(entry.id);
  }

  return (
    <div className="dr-tl">
      {entries.map((entry) => {
        const running = entry.endAt == null;
        const endAt = entry.endAt;
        const when = running
          ? `${formatTime(entry.startAt, tz)} – ${t('timeLog.fromNow')} · ${t('timeLog.live')}`
          : `${formatDayLabel(localDateOf(entry.startAt, tz))} ${formatTime(entry.startAt, tz)} – ${formatTime(endAt ?? entry.startAt, tz)}`;
        return (
          <div key={entry.id}>
            <div className="dr-tl__row">
              {running && <span className="pulse-dot c-indigo" />}
              <span className="dr-tl__when tnum">
                {editingId === entry.id ? (
                  <EntryEditor
                    draft={draft}
                    setDraft={setDraft}
                    onSave={() => commitEdit(entry)}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <button className="btn btn--ghost btn--sm" style={{ padding: 0, height: 'auto' }} onClick={() => startEdit(entry)}>
                    {when}
                  </button>
                )}
              </span>
              {!running && <span className="dr-tl__dur">{formatDuration(Math.round(((endAt ?? entry.startAt) - entry.startAt) / 60000))}</span>}
              <IconButton
                icon="trash"
                size="sm"
                label={t('timeLog.deleteEntry')}
                className="dr-tl__row-btn"
                onClick={() => {
                  deleteEntry.run({ params: { id: entry.id }, taskId, snapshot: entry });
                  toasts.show({ variant: 'default', message: t('toast.entryDeleted'), duration: 6000 });
                }}
              />
            </div>
          </div>
        );
      })}
      {adding && (
        <div className="dr-tl__row">
          <span className="dr-tl__when">
            <EntryEditor draft={draft} setDraft={setDraft} onSave={commitCreate} onCancel={() => setAdding(false)} />
          </span>
        </div>
      )}
      <div className="dr-tl__total">
        <span>{t('timeLog.totalLogged')}</span>
        <span className="tnum">{formatDuration(total)}</span>
      </div>
      <Button variant="secondary" size="sm" style={{ marginTop: 10 }} onClick={() => setAdding(true)} disabled={adding}>
        <Icon name="plus" />
        {t('timeLog.addEntry')}
      </Button>
    </div>
  );
}

function EntryEditor({
  draft,
  setDraft,
  onSave,
  onCancel,
}: {
  draft: Draft;
  setDraft: (draft: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation('drawer');
  return (
    <span className="dr-inline" style={{ gap: 4, flexWrap: 'wrap' }}>
      <DateInput value={draft.date} onChange={(date) => setDraft({ ...draft, date })} />
      <TimeInput value={draft.start} onChange={(start) => setDraft({ ...draft, start })} style={{ width: 64 }} />
      <span className="text-3">–</span>
      <TimeInput value={draft.end} onChange={(end) => setDraft({ ...draft, end })} style={{ width: 64 }} />
      <Button size="sm" onClick={onSave}>
        {t('common.apply')}
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>
        {t('common.cancel')}
      </Button>
    </span>
  );
}

function todayIn(tz: TimeZone): LocalDate {
  return Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
}

function localDateOf(t: EpochMs, tz: TimeZone): LocalDate {
  return Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
}

function localTimeOf(t: EpochMs, tz: TimeZone): LocalTime {
  const z = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz);
  return `${String(z.hour).padStart(2, '0')}:${String(z.minute).padStart(2, '0')}` as LocalTime;
}
