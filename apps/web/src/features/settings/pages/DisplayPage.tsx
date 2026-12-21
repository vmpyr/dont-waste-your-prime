// Day & display: day boundaries (visual bar + per-weekday), night
// rendering, grid granularity, default views, week numbers, month routines.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoundarySettings, DayBoundary, Granularity, NightRender, ViewKind } from '@prime/contracts';
import { useSettings } from '../../../hooks/useQueries.ts';
import { useOnline } from '../../../hooks/useOnline.ts';
import { Icon, Switch, TimeInput } from '../../../ui/index.ts';
import { DayRing } from '../../onboarding/DayRing.tsx';
import { Row, SaveStatus, Section } from '../controls.tsx';
import { useSettingsPatch } from '../useSettingsPatch.ts';
import '../settings.css';

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const DAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
const GRANULARITIES: Granularity[] = [5, 10, 15, 30];
const VIEWS: ViewKind[] = ['day', 'week', 'month', 'agenda'];

export function DisplayPage() {
  const { t } = useTranslation('settings');
  const { data: settings } = useSettings();
  const { patch, saving } = useSettingsPatch();
  const online = useOnline();
  const [perDay, setPerDay] = useState<Record<number, DayBoundary> | null>(null);

  const boundaries: BoundarySettings = perDay
    ? { perWeekday: true, default: settings?.dayBoundaries.default ?? { start: '08:00', end: '00:00' }, days: { ...perDay } as BoundarySettings['days'] }
    : settings?.dayBoundaries ?? { perWeekday: false, default: { start: '08:00', end: '00:00' }, days: {} as BoundarySettings['days'] };

  const setBoundary = (b: BoundarySettings): void => {
    patch({ dayBoundaries: b });
    setPerDay(null);
  };

  const togglePerWeekday = (on: boolean): void => {
    const base = settings?.dayBoundaries;
    if (!base) return;
    setPerDay(on ? { ...base.days } : null);
    patch({ dayBoundaries: { ...base, perWeekday: on } });
  };

  const setDay = (weekday: number, next: DayBoundary): void => {
    const base = boundaries;
    const days = { ...base.days, [weekday]: next };
    patch({ dayBoundaries: { ...base, perWeekday: true, days } });
    setPerDay(days);
  };

  return (
    <>
      <Section title={t('display.sectionDay')} status={<SaveStatus saving={saving} online={online} />} />
      <Row label={t('display.dayBoundaries')} desc={t('display.dayBoundariesDesc')} stack>
        <DayRing
          variant="st"
          start={boundaries.default.start}
          end={boundaries.default.end}
          disabled={!online}
          onChange={(start, end) => setBoundary({ ...boundaries, perWeekday: false, default: { start, end } })}
        />
      </Row>
      <Row label={t('display.perWeekday')} desc={t('display.perWeekdayDesc')}>
        <Switch
          checked={boundaries.perWeekday}
          onChange={togglePerWeekday}
          disabled={!online}
          label={t('display.perWeekday')}
        />
      </Row>
      {boundaries.perWeekday && (
        <div className="st-perday">
          {WEEKDAYS.map((d) => {
            const b = boundaries.days[d] ?? boundaries.default;
            return (
              <div className="st-perday__row" key={d}>
                <span className="st-perday__day">{t(`weekdays.${DAY_KEYS[d - 1]}`)}</span>
                <span className="st-perday__sep">{t('display.starts')}</span>
                <TimeInput value={b.start} onChange={(start) => setDay(d, { ...b, start })} disabled={!online} />
                <span className="st-perday__sep">{t('display.ends')}</span>
                <TimeInput value={b.end} onChange={(end) => setDay(d, { ...b, end })} disabled={!online} />
              </div>
            );
          })}
        </div>
      )}
      <Row label={t('display.nightRender')} desc={t('display.nightRenderDesc')}>
        <div className="st-night">
          {(['collapsed', 'expanded'] as NightRender[]).map((mode) => {
            const titleKey = mode === 'collapsed' ? 'nightCollapsed' : 'nightExpanded';
            const descKey = mode === 'collapsed' ? 'nightCollapsedDesc' : 'nightExpandedDesc';
            return (
              <label
                key={mode}
                className={[
                  'st-night__opt',
                  (settings?.nightRender ?? 'collapsed') === mode && 'is-active',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <span
                  className={[
                    'st-night__prev',
                    mode === 'collapsed' && 'st-night__prev--strip',
                    mode === 'expanded' && 'st-night__prev--expanded',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                />
                <span className="st-night__row">
                  <span className="radio">
                    <input
                      type="radio"
                      name="night"
                      checked={(settings?.nightRender ?? 'collapsed') === mode}
                      disabled={!online}
                      aria-label={t(`display.${titleKey}`)}
                      onChange={() => patch({ nightRender: mode })}
                    />
                    <span className="radio__box" />
                  </span>
                  <span className="st-night__title">{t(`display.${titleKey}`)}</span>
                </span>
                <span className="st-row__desc">{t(`display.${descKey}`)}</span>
              </label>
            );
          })}
        </div>
      </Row>

      <Section title={t('display.sectionGrid')} />
      <Row label={t('display.granularity')} desc={t('display.granularityDesc')}>
        <select
          className="select"
          value={String(settings?.granularityMin ?? 15)}
          disabled={!online}
          onChange={(e) => patch({ granularityMin: Number(e.target.value) as Granularity })}
        >
          {GRANULARITIES.map((g) => (
            <option key={g} value={g}>
              {t('display.granularityMin', { n: g })}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('display.defaultView')} desc={t('display.defaultViewDesc')}>
        <div className="st-viewrow">
          <label className="st-view">
            {t('display.desktop')}
            <select className="select" value={settings?.defaultViewDesktop ?? 'week'} disabled={!online} onChange={(e) => patch({ defaultViewDesktop: e.target.value as ViewKind })}>
              {VIEWS.map((v) => (
                <option key={v} value={v}>
                  {t(`view.${v}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="st-view">
            {t('display.mobile')}
            <select className="select" value={settings?.defaultViewMobile ?? 'day'} disabled={!online} onChange={(e) => patch({ defaultViewMobile: e.target.value as ViewKind })}>
              {VIEWS.map((v) => (
                <option key={v} value={v}>
                  {t(`view.${v}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Row>
      <Row label={t('display.upcomingDays')} desc={t('display.upcomingDaysDesc')}>
        <div className="st-stepper">
          <button className="st-wd" type="button" aria-label="−" disabled={!online || (settings?.upcomingDays ?? 7) <= 1} onClick={() => patch({ upcomingDays: (settings?.upcomingDays ?? 7) - 1 })}>
            <Icon name="minus" />
          </button>
          <span className="st-stepper__val">{t('display.days', { n: settings?.upcomingDays ?? 7 })}</span>
          <button className="st-wd" type="button" aria-label="+" disabled={!online || (settings?.upcomingDays ?? 7) >= 31} onClick={() => patch({ upcomingDays: (settings?.upcomingDays ?? 7) + 1 })}>
            <Icon name="plus" />
          </button>
        </div>
      </Row>
      <Row label={t('display.showWeekNumbers')} desc={t('display.showWeekNumbersDesc')}>
        <Switch checked={settings?.showWeekNumbers ?? false} onChange={(v) => patch({ showWeekNumbers: v })} disabled={!online} label={t('display.showWeekNumbers')} />
      </Row>
      <Row label={t('display.monthRoutines')} desc={t('display.monthRoutinesDesc')}>
        <Switch checked={settings?.monthShowRoutines ?? true} onChange={(v) => patch({ monthShowRoutines: v })} disabled={!online} label={t('display.monthRoutines')} />
      </Row>
    </>
  );
}
