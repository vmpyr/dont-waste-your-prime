// Reports list: 12-week sparkline, report-history rows, generate CTA.
import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { LocalDate, ReportListItem } from '@prime/contracts';
import { useOnline } from '../../hooks/useOnline.ts';
import { useResolvedLocale } from '../../hooks/useResolvedLocale.ts';
import { useSettings } from '../../hooks/useQueries.ts';
import { Button, EmptyState, Icon, IconButton, Skeleton } from '../../ui/index.ts';
import { downloadReportExport, useReportList } from './useReports.ts';
import { ReportRow } from './sections/ReportRow.tsx';
import { SparklineCard } from './sections/SparklineCard.tsx';
import { PreflightWizard } from './PreflightWizard.tsx';
import { weekRangeLabel, weekStartOf } from './week.ts';
import './reports.css';

function todayIn(tz: string): LocalDate {
  return Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
}

export default function ReportsScreen() {
  const { t } = useTranslation('reports');
  const navigate = useNavigate();
  const { data: settings } = useSettings();
  const { hour12 } = useResolvedLocale(settings);
  const online = useOnline();
  const list = useReportList();
  const [wizardWeek, setWizardWeek] = useState<LocalDate | null>(null);
  const [pickerWeek, setPickerWeek] = useState<LocalDate | null>(null);

  const tz = settings?.timezone ?? 'UTC';
  const weekStartDay = settings?.weekStart ?? 1;
  const currentWeek = weekStartOf(todayIn(tz), weekStartDay);
  const picker = pickerWeek ?? currentWeek;

  const items = useMemo(() => {
    if (!list.data) return [];
    return [...list.data].sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  }, [list.data]);

  if (list.isLoading) {
    return (
      <div className="rp-page">
        <div className="rp-card" style={{ padding: 16 }}>
          <Skeleton style={{ width: '38%', height: 14, marginBottom: 14 }} />
          <Skeleton style={{ width: '100%', height: 120 }} />
        </div>
      </div>
    );
  }

  if (list.isError) {
    return (
      <div className="rp-page">
        <div className="rp-card">
          <EmptyState
            icon="alert-circle"
            title={t('errorTitle')}
            hint={t('errorHint')}
            action={
              <Button variant="primary" onClick={() => void list.refetch()}>
                {t('retry')}
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const shiftPicker = (dir: -1 | 1) =>
    setPickerWeek(Temporal.PlainDate.from(picker).add({ days: 7 * dir }).toString() as LocalDate);

  const hasCurrent = items.some((i) => i.weekStart === currentWeek);
  const currentItem: ReportListItem = {
    weekStart: currentWeek,
    completionTime: 0,
    completionCount: 0,
    plannedMin: 0,
    actualMin: 0,
    stale: false,
    partial: true,
    generatedAt: 0,
  };
  const rows = hasCurrent ? items : [currentItem, ...items];

  const onGenerated = (report: { weekStart: LocalDate }) => {
    setWizardWeek(null);
    navigate({ to: '/reports/$weekStart', params: { weekStart: report.weekStart } });
  };

  return (
    <div className="rp-page">
      <div className="rp-report-head">
        <div className="rp-report-head__titles">
          <Button variant="ghost" size="sm" onClick={() => navigate({ to: '/calendar' })}>
            <Icon name="chevron-left" />
            {t('backToCalendar')}
          </Button>
          <span className="rp-report-head__title">{t('title')}</span>
        </div>
        <div className="rp-report-head__spacer" />
        <div className="rp-report-head__actions">
          <div className="rp-weekpicker" role="group" aria-label={t('title')}>
            <IconButton icon="chevron-left" variant="ghost" size="sm" label={t('previousWeek')} onClick={() => shiftPicker(-1)} className="rp-weekpicker__btn" />
            <button type="button" className="rp-weekpicker__label">
              {weekRangeLabel(picker)}
              <Icon name="chevron-down" />
            </button>
            <IconButton icon="chevron-right" variant="ghost" size="sm" label={t('nextWeek')} onClick={() => shiftPicker(1)} className="rp-weekpicker__btn" />
          </div>
          <Button variant="primary" disabled={!online} onClick={() => setWizardWeek(picker)}>
            {t('generate')}
          </Button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rp-card">
          <EmptyState
            icon="bar-chart"
            title={t('emptyTitle')}
            hint={t('emptyHint')}
            action={
              <Button variant="primary" disabled={!online} onClick={() => setWizardWeek(currentWeek)}>
                {t('generateThisWeek')}
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <SparklineCard items={items} />
          <div className="rp-card">
            <div className="rp-card__head">
              <span className="rp-card__title">{t('reportHistory')}</span>
              <span style={{ flex: 1 }} />
              <span className="rp-card__sub">{t('oneSnapshotPerWeek')}</span>
            </div>
            <div className="rp-list">
              {rows.map((item) => {
                const isCurrent = item.weekStart === currentWeek;
                const itemIndex = items.indexOf(item);
                const next = itemIndex >= 0 ? (items[itemIndex + 1] ?? null) : null;
                return (
                  <ReportRow
                    key={item.weekStart}
                    item={item}
                    isCurrent={isCurrent}
                    prev={next}
                    tz={tz}
                    hour12={hour12}
                    onOpen={() => {
                      if (!isCurrent) navigate({ to: '/reports/$weekStart', params: { weekStart: item.weekStart } });
                    }}
                    onGenerate={() => setWizardWeek(item.weekStart)}
                    onRegenerate={() => setWizardWeek(item.weekStart)}
                    onExport={(format) => void downloadReportExport(item.weekStart, format)}
                  />
                );
              })}
            </div>
          </div>
        </>
      )}

      {wizardWeek && (
        <PreflightWizard
          weekStart={wizardWeek}
          onClose={() => setWizardWeek(null)}
          onGenerated={(report) => onGenerated(report)}
        />
      )}
    </div>
  );
}
