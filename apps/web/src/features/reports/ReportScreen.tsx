// Weekly report view: headline KPIs, by-space, estimation, reflections,
// routines, template aggregates, heatmap, missed, insights + regenerate/export.
import { useState } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ApiError, type LocalDate } from '@prime/contracts';
import { formatDayLabel, formatTime } from '@prime/core/format';
import { useOnline } from '../../hooks/useOnline.ts';
import { useResolvedLocale } from '../../hooks/useResolvedLocale.ts';
import { useSettings } from '../../hooks/useQueries.ts';
import { Banner, Button, EmptyState, Icon, Skeleton } from '../../ui/index.ts';
import { useReport } from './useReports.ts';
import { PreflightWizard } from './PreflightWizard.tsx';
import { BySpace } from './sections/BySpace.tsx';
import { Estimation } from './sections/Estimation.tsx';
import { ExportMenu } from './sections/ExportMenu.tsx';
import { Headline } from './sections/Headline.tsx';
import { HeatmapCard } from './sections/HeatmapCard.tsx';
import { Insights } from './sections/Insights.tsx';
import { Missed } from './sections/Missed.tsx';
import { Reflections } from './sections/Reflections.tsx';
import { Routines } from './sections/Routines.tsx';
import { Templates } from './sections/Templates.tsx';
import { weekTitleLabel } from './week.ts';
import './reports.css';

export default function ReportScreen() {
  const { t } = useTranslation('reports');
  const params = useParams({ strict: false });
  const weekStart = params.weekStart as LocalDate;
  const navigate = useNavigate();
  const { data: settings } = useSettings();
  const { hour12 } = useResolvedLocale(settings);
  const online = useOnline();
  const report = useReport(weekStart);
  const [wizardOpen, setWizardOpen] = useState(false);

  const tz = settings?.timezone ?? 'UTC';
  const notFound = report.error instanceof ApiError && report.error.code === 'not_found';

  if (report.isLoading) {
    return (
      <div className="rp-page">
        <Skeleton style={{ width: 240, height: 22 }} />
        <div className="rp-card" style={{ padding: 16 }}>
          <Skeleton style={{ width: '30%', height: 14, marginBottom: 14 }} />
          <Skeleton style={{ width: '100%', height: 90 }} />
        </div>
        <div className="rp-card" style={{ padding: '6px 16px' }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: 'flex', gap: 16, height: 58, borderBottom: i < 2 ? '1px solid var(--border-subtle)' : 0, alignItems: 'center' }}>
              <Skeleton style={{ width: 110, height: 14 }} />
              <Skeleton style={{ width: 54, height: 22 }} />
              <Skeleton style={{ width: 90, height: 12 }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (report.isError || !report.data) {
    if (notFound) {
      return (
        <div className="rp-page">
          <div className="rp-card">
            <EmptyState
              icon="bar-chart"
              title={t('noReportTitle')}
              hint={t('noReportHint')}
              action={
                <Button variant="primary" disabled={!online} onClick={() => setWizardOpen(true)}>
                  {t('generate')}
                </Button>
              }
            />
          </div>
        </div>
      );
    }
    return (
      <div className="rp-page">
        <div className="rp-card">
          <EmptyState
            icon="alert-circle"
            title={t('errorTitle')}
            hint={t('errorHint')}
            action={
              <Button variant="primary" onClick={() => void report.refetch()}>
                {t('retry')}
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const data = report.data;
  // WeeklyReportDTO nests the snapshot under `.data`; the DTO fields
  // (stale/partial/generatedAt) live on the row itself.
  const snapshot = data.data;
  const generatedLabel = formatGenerated(data.generatedAt, tz, hour12);

  return (
    <div className="rp-page">
      <div className="rp-report-head">
        <div className="rp-report-head__titles">
          <Button variant="ghost" size="sm" onClick={() => navigate({ to: '/reports' })}>
            <Icon name="chevron-left" />
            {t('title')}
          </Button>
          <span className="rp-report-head__title">{t('weekOfTitle', { range: weekTitleLabel(weekStart) })}</span>
          {data.stale && (
            <span className="badge badge--stale">
              <Icon name="alert-triangle" />
              {t('dataChanged')}
            </span>
          )}
        </div>
        <div className="rp-report-head__spacer" />
        <div className="rp-report-head__actions">
          <Button variant="secondary" disabled={!online} onClick={() => setWizardOpen(true)}>
            <Icon name="refresh" />
            {t('regenerate')}
          </Button>
          <ExportMenu weekStart={weekStart} />
        </div>
      </div>

      {data.stale && (
        <Banner variant="warning" action={<Button size="sm" disabled={!online} onClick={() => setWizardOpen(true)}>{t('regenerate')}</Button>}>
          {t('staleBanner')} ({generatedLabel}).
        </Banner>
      )}

      {data.partial && (
        <Banner variant="info">
          {t('partialWeek')} — {t('partialBannerBody', { time: generatedLabel })}
        </Banner>
      )}

      <Headline headline={snapshot.headline} generatedLabel={generatedLabel} />
      <BySpace spaces={snapshot.bySpace} />
      <Estimation estimation={snapshot.estimation} />
      <Reflections reflections={snapshot.reflections} />
      <Routines routines={snapshot.routines} />
      <Templates templates={snapshot.templates} />
      <HeatmapCard heatmap={snapshot.heatmap} />
      <Missed missedList={snapshot.missedList} rescheduledCount={snapshot.rescheduledCount} tz={tz} hour12={hour12} />
      <Insights insights={snapshot.insights} />

      {wizardOpen && (
        <PreflightWizard
          weekStart={weekStart}
          onClose={() => setWizardOpen(false)}
          onGenerated={() => setWizardOpen(false)}
        />
      )}
    </div>
  );
}

function formatGenerated(generatedAt: number, tz: string, hour12: boolean): string {
  const zdt = Temporal.Instant.fromEpochMilliseconds(generatedAt).toZonedDateTimeISO(tz);
  const date = zdt.toPlainDate().toString() as LocalDate;
  return `${formatDayLabel(date)} ${formatTime(generatedAt, tz, hour12)}`;
}
