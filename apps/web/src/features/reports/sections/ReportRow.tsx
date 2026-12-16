// One report-history row (or the current-week "not generated" row).
import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalDate, ReportListItem, TimeZone } from '@prime/contracts';
import { formatDayLabel, formatDuration, formatTime } from '@prime/core/format';
import { Badge, Button, Icon, Menu, Popover, type MenuItem } from '../../../ui/index.ts';
import { deltaPts, pct } from '../format.ts';
import { weekRangeLabel } from '../week.ts';
import { DeltaLabel } from './Headline.tsx';

function generatedLabel(generatedAt: number, tz: TimeZone, hour12: boolean): string {
  const date = Temporal.Instant.fromEpochMilliseconds(generatedAt).toZonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
  return `${formatDayLabel(date)} · ${formatTime(generatedAt, tz, hour12)}`;
}

export function ReportRow({
  item,
  isCurrent,
  prev,
  tz,
  hour12,
  onOpen,
  onGenerate,
  onRegenerate,
  onExport,
}: {
  item: ReportListItem;
  isCurrent: boolean;
  prev: ReportListItem | null;
  tz: TimeZone;
  hour12: boolean;
  onOpen: () => void;
  onGenerate: () => void;
  onRegenerate: () => void;
  onExport: (format: 'md' | 'json') => void;
}) {
  const { t } = useTranslation('reports');
  const [menuOpen, setMenuOpen] = useState(false);

  if (isCurrent) {
    return (
      <div className="rp-row">
        <div className="rp-row__week">
          <span className="rp-row__title">{t('thisWeek')}</span>
          <span className="rp-row__sub">{weekRangeLabel(item.weekStart)}</span>
        </div>
        <div className="rp-row__notgen" style={{ gridColumn: '2 / 5' }}>
          <Badge variant="partial">{t('partialWeek')}</Badge>
          <span>{t('notGenerated')}</span>
        </div>
        <div style={{ gridColumn: '5 / 8', justifySelf: 'end' }}>
          <Button variant="primary" size="sm" onClick={onGenerate}>
            {t('generate')}
          </Button>
        </div>
      </div>
    );
  }

  const delta = deltaPts(item.completionTime, prev?.completionTime ?? null);
  const onRowKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen();
    }
  };
  const menuItems: MenuItem[] = [
    { id: 'regenerate', icon: 'refresh', label: t('regenerate'), onSelect: () => { setMenuOpen(false); onRegenerate(); } },
    { id: 'export-md', icon: 'note', label: t('exportMarkdown'), onSelect: () => { setMenuOpen(false); onExport('md'); } },
    { id: 'export-json', icon: 'code', label: t('exportJSON'), onSelect: () => { setMenuOpen(false); onExport('json'); } },
  ];

  return (
    <div className="rp-row" role="button" tabIndex={0} onClick={onOpen} onKeyDown={onRowKey}>
      <span className="rp-row__title">{weekRangeLabel(item.weekStart)}</span>
      <div>
        <span className="rp-row__pct">{pct(item.completionTime)}</span>
        <span className="rp-row__count">{t('byCount', { pct: pct(item.completionCount) })}</span>
      </div>
      <div className="rp-row__hours">
        <span>{t('plannedHours', { value: formatDuration(item.plannedMin) })}</span>
        <em>{t('actualHours', { value: formatDuration(item.actualMin) })}</em>
      </div>
      <div>
        <DeltaLabel delta={delta} />
        <span className="rp-row__dsub">
          {prev ? t('vsPrev', { pct: pct(prev.completionTime) }) : t('noPreviousReport')}
        </span>
      </div>
      <div className="rp-row__badges">
        {item.partial && <Badge variant="partial">{t('partialWeek')}</Badge>}
        {item.stale && <Badge variant="stale">{t('dataChanged')}</Badge>}
      </div>
      <span className="rp-row__gen">{generatedLabel(item.generatedAt, tz, hour12)}</span>
      <Popover
        placement="bottom-end"
        open={menuOpen}
        onOpenChange={setMenuOpen}
        trigger={
          <button
            type="button"
            className={['rp-row__menu', menuOpen && 'is-open'].filter(Boolean).join(' ')}
            aria-label={t('reportActions')}
            aria-haspopup="menu"
            onClick={(e) => e.stopPropagation()}
          >
            <Icon name="more-horizontal" />
          </button>
        }
        content={<Menu items={menuItems} />}
      />
    </div>
  );
}
