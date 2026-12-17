// Event drawer: all-day/floating/busy toggles, date/time, recurrence
// builder + since-year label, reminders, notes. Recurring occurrences edit
// through the scope dialog; single events autosave.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newId } from '@prime/contracts';
import type {
  EventDTO,
  LocalDate,
  LocalTime,
  ReminderRule,
  SpaceDTO,
  TimeZone,
} from '@prime/contracts';
import { formatDayLabel, formatRange, ordinal } from '@prime/core/format';
import { useAction } from '../../api/actions.ts';
import { useMe, useSpaces } from '../../hooks/useQueries.ts';
import { patchEventAction, deleteEventAction } from './actions.ts';
import { Icon } from '../../icons/sprite.tsx';
import {
  Button,
  DateInput,
  Drawer,
  IconButton,
  MarkdownEditor,
  Popover,
  Segmented,
  Switch,
  Tabs,
  TimeInput,
} from '../../ui/index.ts';
import { useToasts } from '../../state/toasts.ts';
import { undoLast } from '../../state/undo.ts';
import { useUi } from '../../state/ui.ts';
import { effectiveRules } from '@prime/core/domain';
import { useDebouncedAutosave, useEventDetail, useEventOccurrence, parseEventKey } from './hooks.ts';
import { RecurrenceBuilder } from './RecurrenceBuilder.tsx';
import { RemindersEditor } from './RemindersEditor.tsx';
import { SpaceSelect } from './bits.tsx';
import { openScopeDialog } from './entries.ts';
import { occurrenceOverridePatch } from './eventOverride.ts';
import { useDrawerFeature } from './state.ts';
import { createEventAction } from './actions.ts';

type TabId = 'details' | 'notes';

export interface EventDrawerProps {
  itemKey: string;
  initialTab?: string;
  onClose?: () => void;
}

export function EventDrawer(props: EventDrawerProps) {
  if (props.itemKey === 'new') return <NewEventDrawer onClose={props.onClose} />;
  return <EventDrawerContent {...props} />;
}

function EventDrawerContent({ itemKey, initialTab, onClose }: EventDrawerProps) {
  const { t } = useTranslation('drawer');
  const close = onClose ?? (() => useUi.getState().closeDrawer());
  const { id, occurrence } = parseEventKey(itemKey);
  const { data: event, isLoading } = useEventDetail(id);
  const occ = useEventOccurrence(id, occurrence);
  const { data: spaces = [] } = useSpaces();
  const { data: me } = useMe();
  const [tab, setTab] = useState<TabId>((initialTab as TabId) || 'details');

  const [title, setTitle] = useState('');
  const [notesMd, setNotesMd] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [floating, setFloating] = useState(false);
  const [busy, setBusy] = useState(true);
  const [date, setDate] = useState<LocalDate | null>(null);
  const [start, setStart] = useState<LocalTime>('09:00');
  const [end, setEnd] = useState<LocalTime>('10:00');
  const [recurrence, setRecurrence] = useState<EventDTO['recurrence']>(null);
  const [sinceYear, setSinceYear] = useState<number | null>(null);
  const [sinceLabel, setSinceLabel] = useState<'turns' | 'anniversary'>('turns');
  const [remindersMode, setRemindersMode] = useState<'inherit' | 'custom' | 'none'>('inherit');
  const [reminders, setReminders] = useState<ReminderRule[]>([]);
  const [spaceId, setSpaceId] = useState('');
  const [projectId, setProjectId] = useState<string | null>(null);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!event) return;
    setTitle(event.title);
    setNotesMd(event.notesMd);
    setAllDay(event.allDay);
    setFloating(event.floating);
    setBusy(event.busy);
    setSpaceId(event.spaceId);
    setProjectId(event.projectId);
    setRecurrence(event.recurrence);
    setSinceYear(event.sinceYear);
    setSinceLabel(event.sinceLabel ?? 'anniversary');
    setRemindersMode(event.remindersMode);
    setReminders(event.reminders);
    if (event.allDay) {
      setDate(occ?.startDate ?? occurrence ?? event.startDate);
    } else if (event.floating && event.startLocal) {
      const tz = me?.settings.timezone ?? 'UTC';
      if (occ && occ.startAt != null) {
        setDate(localDate(occ.startAt, tz));
        setStart(localTime(occ.startAt, tz));
        setEnd(occ.endAt != null ? localTime(occ.endAt, tz) : '10:00');
      } else {
        setDate(localDateFromLocalDateTime(event.startLocal));
        setStart(localTimeFromLocalDateTime(event.startLocal));
        setEnd(event.endLocal ? localTimeFromLocalDateTime(event.endLocal) : '10:00');
      }
    } else if (event.startAt != null || (occ && occ.startAt != null)) {
      const tz = me?.settings.timezone ?? 'UTC';
      const startAt = occ && occ.startAt != null ? occ.startAt : (event.startAt as number);
      setDate(localDate(startAt, tz));
      setStart(localTime(startAt, tz));
      const endAt = occ && occ.endAt != null ? occ.endAt : event.endAt;
      setEnd(endAt != null ? localTime(endAt, tz) : '10:00');
    }
  }, [event, me?.settings.timezone, occ, occurrence]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const patch = useAction(patchEventAction);
  const isOccurrence = !!(event?.recurrence && occurrence);
  const autosave = useDebouncedAutosave(!!event && !isOccurrence, (body) => {
    patch.run({ params: { id }, body: { baseVersion: event?.version ?? 0, ...body } });
  });

  const tz: TimeZone = me?.settings.timezone ?? 'UTC';

  if (isLoading || !event) {
    return <EmptyDrawer onClose={close} label={t('event.notFound')} />;
  }

  const space = spaces.find((s) => s.id === event.spaceId);
  const inherited = effectiveRules(
    { remindersMode: event.remindersMode, reminders: event.reminders },
    event.projectId != null ? space?.projects.find((p) => p.id === event.projectId) ?? null : null,
    space,
    { defaultReminders: me?.settings.defaultReminders ?? [] },
  );

  const saveStatus = isOccurrence ? t('common.saved') : autosave.dirty ? t('common.unsaved') : patch.isPending ? t('common.saving') : t('common.saved');

  function buildBody(): Record<string, unknown> {
    const base: Record<string, unknown> = {};
    if (allDay) {
      base.startDate = date;
      base.endDate = date;
      base.startAt = null;
      base.endAt = null;
      base.startLocal = null;
      base.endLocal = null;
    } else if (floating) {
      base.startLocal = date != null ? `${date}T${start}` : null;
      base.endLocal = date != null ? `${date}T${end}` : null;
      base.startAt = null;
      base.endAt = null;
      base.startDate = null;
      base.endDate = null;
    } else {
      base.startAt = date != null ? toInstant(date, start, tz) : null;
      base.endAt = date != null ? toInstant(date, end, tz) : null;
      base.startLocal = null;
      base.endLocal = null;
      base.startDate = null;
      base.endDate = null;
    }
    return base;
  }

  const commit = (scope: 'this' | 'following' | 'all'): void => {
    if (isOccurrence && scope === 'this') {
      // Single occurrences accept only override fields; series fields 422.
      patch.run({
        params: { id },
        query: occurrence ? { scope, occurrence } : { scope },
        body: {
          baseVersion: event.version,
          ...occurrenceOverridePatch(
            event,
            { title, notesMd, busy, allDay, floating, date, start, end },
            tz,
          ),
        },
      });
      return;
    }
    const body: Record<string, unknown> = {
      baseVersion: event.version,
      title,
      notesMd,
      allDay,
      floating,
      busy,
      spaceId,
      projectId,
      recurrence,
      sinceYear,
      sinceLabel: sinceYear != null ? sinceLabel : null,
      remindersMode,
      reminders,
    };
    Object.assign(body, buildBody());
    if (isOccurrence) {
      // The occurrence date travels in the query (scope-aware PATCH).
      patch.run({
        params: { id },
        query: occurrence ? { scope, occurrence } : { scope },
        body: pruneBody(body),
      });
    } else {
      patch.run({ params: { id }, body: pruneBody(body) });
    }
  }

  function onFieldChange(body: Record<string, unknown>): void {
    if (isOccurrence) return; // occurrence edits commit through the scope dialog (footer Apply)
    autosave.markDirty(body);
  }

  return (
    <Drawer
      open
      onClose={close}
      header={
        <EventHeader
          event={event}
          tz={tz}
          saveStatus={saveStatus}
          title={title}
          setTitle={(v) => {
            setTitle(v);
            if (!isOccurrence) autosave.markDirty({ title: v });
          }}
          occurrence={occurrence}
          occInfo={
            isOccurrence
              ? {
                  date: occ?.startDate ?? occurrence ?? null,
                  startAt: occ?.startAt ?? event.startAt,
                  endAt: occ?.endAt ?? event.endAt,
                }
              : null
          }
          onClose={close}
        />
      }
      tabs={
        <Tabs
          tabs={[
            { id: 'details', label: t('tabs.details') },
            { id: 'notes', label: t('tabs.notes') },
          ]}
          value={tab}
          onChange={(next) => setTab(next as TabId)}
        />
      }
      footer={
        isOccurrence ? (
          <>
            <Button variant="secondary" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={() =>
                openScopeDialog({
                  title: t('event.changeRecurring'),
                  itemLabel: `${title} · ${occurrence}`,
                  variant: 'edit',
                  followingDate: occurrence,
                  subAll: t('scope.allSubEvent'),
                  onApply: (scope) => commit(scope),
                })
              }
            >
              {t('common.apply')}
            </Button>
          </>
        ) : undefined
      }
    >
      {tab === 'details' && (
        <DetailsPane
          spaces={spaces}
          draft={{
            spaceId,
            projectId,
            allDay,
            floating,
            busy,
            date,
            start,
            end,
            recurrence,
            sinceYear,
            sinceLabel,
            remindersMode,
            reminders,
          }}
          setters={{
            setSpaceId: (sid, pid) => {
              setSpaceId(sid);
              setProjectId(pid);
              onFieldChange({ spaceId: sid, projectId: pid });
            },
            setAllDay: (v) => {
              setAllDay(v);
              onFieldChange({ allDay: v });
            },
            setFloating: (v) => {
              setFloating(v);
              onFieldChange({ floating: v });
            },
            setBusy: (v) => {
              setBusy(v);
              onFieldChange({ busy: v });
            },
            setDate: (v) => {
              setDate(v);
              if (!isOccurrence) autosave.markDirty(buildBody());
            },
            setStart: (v) => {
              setStart(v);
              if (!isOccurrence) autosave.markDirty(buildBody());
            },
            setEnd: (v) => {
              setEnd(v);
              if (!isOccurrence) autosave.markDirty(buildBody());
            },
            setRecurrence: (v) => {
              setRecurrence(v);
              if (!isOccurrence) autosave.markDirty({ recurrence: v });
            },
            setSinceYear: (v) => {
              setSinceYear(v);
              if (!isOccurrence) autosave.markDirty({ sinceYear: v });
            },
            setSinceLabel: (v) => {
              setSinceLabel(v);
              if (!isOccurrence) autosave.markDirty({ sinceLabel: v });
            },
            setRemindersMode: (m) => {
              setRemindersMode(m);
              if (!isOccurrence) autosave.markDirty({ remindersMode: m });
            },
            setReminders: (r) => {
              setReminders(r);
              if (!isOccurrence) autosave.markDirty({ reminders: r });
            },
          }}
          inheritedRules={inherited}
          inheritedSource={space?.name ?? ''}
          tz={tz}
          event={event}
        />
      )}
      {tab === 'notes' && (
        <div>
          <MarkdownEditor
            value={notesMd}
            onChange={(v) => {
              setNotesMd(v);
              onFieldChange({ notesMd: v });
            }}
          />
          <div className="dr-sep" />
          <p className="fs-12 text-3">{t('notes.markdownHint')}</p>
        </div>
      )}
    </Drawer>
  );
}

// ---- header ---------------------------------------------------------------

function EventHeader({
  event,
  tz,
  saveStatus,
  title,
  setTitle,
  occurrence,
  occInfo,
  onClose,
}: {
  event: EventDTO;
  tz: TimeZone;
  saveStatus: string;
  title: string;
  setTitle: (v: string) => void;
  occurrence?: string;
  occInfo: { date: string | null; startAt: number | null; endAt: number | null } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation('drawer');
  const deleteEvent = useAction(deleteEventAction);
  const [menuOpen, setMenuOpen] = useState(false);
  const toasts = useToasts.getState();

  function onDelete(): void {
    setMenuOpen(false);
    if (event.recurrence && occurrence) {
      openScopeDialog({
        title: t('event.recurringDeleteTitle'),
        itemLabel: `${title} · ${occurrence}`,
        variant: 'delete',
        followingDate: occurrence,
        subAllDelete: t('event.allDeleteSub'),
        onApply: (scope) => {
          if (scope === 'all') {
            deleteEvent.run({ params: { id: event.id } });
          } else {
            deleteEvent.run({ params: { id: event.id }, query: { scope, occurrence } });
          }
          toasts.show({ variant: 'default', message: t('toast.eventDeleted'), duration: 8000, actions: [{ label: t('toast.undo'), onClick: () => void undoLast() }] });
          onClose();
        },
      });
      return;
    }
    deleteEvent.run({ params: { id: event.id }, snapshot: event });
    toasts.show({ variant: 'default', message: t('toast.eventDeleted'), duration: 8000, actions: [{ label: t('toast.undo'), onClick: () => void undoLast() }] });
    onClose();
  }

  return (
    <div className="dr-header">
      <div className="dr-header__row">
        <Icon name="calendar" className="dr-typeicon" />
        <input className="drawer__title dr-title" value={title} aria-label={t('header.taskIconLabel')} onChange={(e) => setTitle(e.target.value)} />
        <div className="dr-actions">
          <Popover
            open={menuOpen}
            onOpenChange={setMenuOpen}
            placement="bottom-end"
            trigger={<IconButton icon="more-horizontal" size="sm" label={t('common.more')} onClick={() => setMenuOpen(true)} />}
            content={
              <div className="menu" role="menu">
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
        <span>{eventStatusLine(event, tz, (k, o) => String(t(k, o as Record<string, unknown>)), occInfo)}</span>
        <span className="dr-save">{saveStatus}</span>
      </div>
    </div>
  );
}

// ---- details --------------------------------------------------------------

function DetailsPane({
  spaces,
  draft,
  setters,
  inheritedRules,
  inheritedSource,
  tz,
  event,
}: {
  spaces: SpaceDTO[];
  draft: {
    spaceId: string;
    projectId: string | null;
    allDay: boolean;
    floating: boolean;
    busy: boolean;
    date: LocalDate | null;
    start: LocalTime;
    end: LocalTime;
    recurrence: EventDTO['recurrence'];
    sinceYear: number | null;
    sinceLabel: 'turns' | 'anniversary';
    remindersMode: 'inherit' | 'custom' | 'none';
    reminders: ReminderRule[];
  };
  setters: {
    setSpaceId: (sid: string, pid: string | null) => void;
    setAllDay: (v: boolean) => void;
    setFloating: (v: boolean) => void;
    setBusy: (v: boolean) => void;
    setDate: (v: LocalDate) => void;
    setStart: (v: LocalTime) => void;
    setEnd: (v: LocalTime) => void;
    setRecurrence: (v: EventDTO['recurrence']) => void;
    setSinceYear: (v: number | null) => void;
    setSinceLabel: (v: 'turns' | 'anniversary') => void;
    setRemindersMode: (m: 'inherit' | 'custom' | 'none') => void;
    setReminders: (r: ReminderRule[]) => void;
  };
  inheritedRules: ReminderRule[];
  inheritedSource: string;
  tz: TimeZone;
  event: EventDTO;
}) {
  const { t } = useTranslation('drawer');
  const isYearly = draft.recurrence?.freq === 'yearly';
  const sincePreview =
    draft.sinceYear != null && draft.date != null
      ? sincePreviewLabel(draft.sinceYear, draft.date, draft.sinceLabel, event.title)
      : '';

  return (
    <div className="dr-prop">
      <div className="dr-prop__row">
        <span className="dr-prop__label">{t('details.space')}</span>
        <span className="dr-prop__value">
          <SpaceSelect spaces={spaces} spaceId={draft.spaceId} projectId={draft.projectId} onChange={setters.setSpaceId} includeProject />
        </span>
      </div>
      <div className="dr-prop__row">
        <span className="dr-prop__label">{t('details.allDay')}</span>
        <span className="dr-prop__value">
          <Switch checked={draft.allDay} onChange={setters.setAllDay} label={t('details.allDay')} />
        </span>
      </div>
      <div className="dr-prop__row dr-prop__row--top">
        <span className="dr-prop__label" style={{ marginTop: 3 }}>
          {draft.allDay ? t('details.date') : t('details.dateAndTime')}
        </span>
        <span className="dr-prop__value" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {draft.allDay ? (
            <DateInput value={draft.date} onChange={setters.setDate} />
          ) : (
            <div className="dr-schedule-edit">
              <DateInput value={draft.date} onChange={setters.setDate} />
              <span className="dr-inline">
                <TimeInput value={draft.start} onChange={setters.setStart} style={{ width: 64 }} />
                <span className="text-3">–</span>
                <TimeInput value={draft.end} onChange={setters.setEnd} style={{ width: 64 }} />
              </span>
            </div>
          )}
        </span>
      </div>
      <div className="dr-prop__row">
        <span className="dr-prop__label">{t('details.floating')}</span>
        <span className="dr-prop__value">
          <Switch checked={draft.floating} onChange={setters.setFloating} label={t('details.floating')} />
        </span>
      </div>
      <div className="dr-prop__row dr-prop__row--top">
        <span className="dr-prop__label" style={{ marginTop: 3 }}>
          {t('details.showAs')}
        </span>
        <span className="dr-prop__value">
          <Segmented
            options={[
              { value: 'free', label: t('details.free') },
              { value: 'busy', label: t('details.busy') },
            ]}
            value={draft.busy ? 'busy' : 'free'}
            onChange={(v) => setters.setBusy(v === 'busy')}
          />
        </span>
      </div>
      <div className="dr-prop__row dr-prop__row--top">
        <span className="dr-prop__label" style={{ marginTop: 3 }}>
          {t('details.repeat')}
        </span>
        <span className="dr-prop__value" style={{ alignItems: 'flex-start' }}>
          <RecurrenceBuilder value={draft.recurrence} onChange={setters.setRecurrence} startsOn={draft.date ?? todayIn(tz)} />
        </span>
      </div>
      {isYearly && (
        <div className="dr-prop__row dr-prop__row--top">
          <span className="dr-prop__label" style={{ marginTop: 3 }}>
            {t('details.sinceYear')}
          </span>
          <span className="dr-prop__value" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 2 }}>
            <span className="dr-inline">
              <YearInput value={draft.sinceYear} onChange={setters.setSinceYear} />
              {draft.sinceYear != null && (
                <Segmented
                  options={[
                    { value: 'turns', label: t('details.turns') },
                    { value: 'anniversary', label: t('details.anniversary') },
                  ]}
                  value={draft.sinceLabel}
                  onChange={setters.setSinceLabel}
                />
              )}
            </span>
            {sincePreview && <span className="fs-12 text-2">{t('details.sincePreview', { label: sincePreview })}</span>}
          </span>
        </div>
      )}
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
          allDay={draft.allDay}
          inheritSourceName={inheritedSource}
          inheritRules={inheritedRules}
          inheritEmptyLabel={t('reminders.noDefault')}
        />
      </div>
    </div>
  );
}

function YearInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const { t } = useTranslation('drawer');
  const [text, setText] = useState(value != null ? String(value) : '');
  return (
    <input
      className="input"
      style={{ width: 72 }}
      value={text}
      placeholder={t('details.sinceYear')}
      inputMode="numeric"
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value === '') onChange(null);
        else if (!Number.isNaN(n) && n >= 1) onChange(n);
      }}
    />
  );
}

// ---- helpers --------------------------------------------------------------

function eventStatusLine(
  event: EventDTO,
  tz: TimeZone,
  t: (k: string, o?: object) => string,
  occ?: { date: string | null; startAt: number | null; endAt: number | null } | null,
): string {
  const date = occ?.date ?? null;
  if (event.allDay && (date ?? event.startDate)) {
    return `${formatDayLabel((date ?? event.startDate) as string)} · ${t('status.allDay')}`;
  }
  if (event.floating && event.startLocal) {
    return `${formatDayLabel(localDateFromLocalDateTime(event.startLocal))} · ${localTimeFromLocalDateTime(event.startLocal)}–${event.endLocal ? localTimeFromLocalDateTime(event.endLocal) : ''}`;
  }
  const startAt = occ?.startAt ?? event.startAt;
  if (startAt != null) {
    return `${formatDayLabel(localDate(startAt, tz))} · ${formatRange(startAt, (occ?.endAt ?? event.endAt) ?? startAt, tz)}`;
  }
  return '';
}

function sincePreviewLabel(sinceYear: number, date: LocalDate, label: 'turns' | 'anniversary', title: string): string {
  const n = Temporal.PlainDate.from(date).year - sinceYear;
  if (n < 1) return '';
  if (label === 'turns') return `${title} turns ${n}`;
  return `${ordinal(n)} anniversary · ${title}`;
}

function pruneBody(body: Record<string, unknown>): Record<string, unknown> {
  return body;
}

function EmptyDrawer({ onClose, label }: { onClose: () => void; label: string }) {
  const { t } = useTranslation('drawer');
  return (
    <Drawer open onClose={onClose} header={<div className="dr-header"><div className="dr-header__row"><span className="fs-14 text-3">{label}</span></div></div>}>
      <p className="fs-12 text-3">{t('empty.hint')}</p>
    </Drawer>
  );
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

function localDateFromLocalDateTime(dt: string): LocalDate {
  return dt.split('T')[0] as LocalDate;
}

function localTimeFromLocalDateTime(dt: string): LocalTime {
  return dt.split('T')[1] as LocalTime;
}

function todayIn(tz: TimeZone): LocalDate {
  return Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
}

// ---- new-event editor ('new' mode; quick-add "Open full editor") ----

function NewEventDrawer({ onClose }: { onClose?: () => void }) {
  const { t } = useTranslation('drawer');
  const close = onClose ?? (() => useUi.getState().closeDrawer());
  const draft = useDrawerFeature((s) => s.newEventDraft);
  const { data: spaces = [] } = useSpaces();
  const { data: me } = useMe();
  const create = useAction(createEventAction);
  const tz: TimeZone = me?.settings.timezone ?? 'UTC';

  const isAllDay = draft?.allDay ?? true;
  const startAt = draft?.startAt ?? null;
  const startDate = draft?.allDay ? draft.startDate : startAt != null ? localDate(startAt, tz) : draft?.startDate ?? todayIn(tz);

  const [title, setTitle] = useState(draft?.title ?? '');
  const [allDay, setAllDay] = useState(isAllDay);
  const [date, setDate] = useState<LocalDate>(startDate ?? todayIn(tz));
  const [start, setStart] = useState<LocalTime>(() => (startAt != null ? localTime(startAt, tz) : '09:00'));
  const [end, setEnd] = useState<LocalTime>(() => (startAt != null && draft?.endAt != null ? localTime(draft.endAt, tz) : '10:00'));
  const [notesMd, setNotesMd] = useState('');
  const defaultSpaceId =
    draft?.spaceId ||
    me?.settings.lastUsedSpaceId ||
    spaces.find((s) => s.visible && s.archivedAt == null)?.id ||
    spaces.find((s) => s.archivedAt == null)?.id ||
    '';
  const [spaceId, setSpaceId] = useState(draft?.spaceId || defaultSpaceId);
  const [projectId, setProjectId] = useState<string | null>(draft?.projectId ?? null);

  // Spaces/settings arrive async — backfill the default space afterwards.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!spaceId && defaultSpaceId) setSpaceId(defaultSpaceId);
  }, [spaceId, defaultSpaceId]);

  const effectiveSpaceId = spaceId || defaultSpaceId;
  const canCreate = title.trim().length > 0 && effectiveSpaceId !== '';

  const handleCreate = (): void => {
    const body: Record<string, unknown> = {
      id: newId(),
      spaceId: effectiveSpaceId,
      title: title.trim() || t('header.eventTitlePlaceholder'),
      tz,
    };
    if (projectId) body.projectId = projectId;
    if (allDay) {
      body.allDay = true;
      body.startDate = date;
      body.endDate = date;
    } else {
      body.allDay = false;
      const startInstant = toInstant(date, start, tz);
      let endInstant = toInstant(date, end, tz);
      if (endInstant <= startInstant) endInstant = startInstant + 3_600_000;
      body.startAt = startInstant;
      body.endAt = endInstant;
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
              <Icon name="calendar" />
            </span>
            <input
              className="drawer__title dr-title"
              value={title}
              placeholder={t('header.eventTitlePlaceholder')}
              aria-label={t('header.eventTitlePlaceholder')}
              onChange={(e) => setTitle(e.target.value)}
              /* eslint-disable-next-line jsx-a11y/no-autofocus -- new-item drawer focuses the title */
              autoFocus
            />
          </div>
          <div className="dr-status">
            <span>{t('header.newEvent')}</span>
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
          <span className="dr-prop__label">{t('details.allDay')}</span>
          <span className="dr-prop__value">
            <Switch checked={allDay} onChange={setAllDay} label={t('details.allDay')} />
          </span>
        </div>
        <div className="dr-prop__row">
          <span className="dr-prop__label">{allDay ? t('details.date') : t('details.dateAndTime')}</span>
          <span className="dr-prop__value">
            {allDay ? (
              <DateInput value={date} onChange={setDate} />
            ) : (
              <div className="dr-schedule-edit">
                <DateInput value={date} onChange={setDate} />
                <span className="dr-inline">
                  <TimeInput value={start} onChange={setStart} style={{ width: 64 }} />
                  <span className="text-3">–</span>
                  <TimeInput value={end} onChange={setEnd} style={{ width: 64 }} />
                </span>
              </div>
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
