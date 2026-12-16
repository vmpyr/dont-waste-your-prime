// Note-template aggregates, one card per field type.
import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TemplateAggregate } from '@prime/contracts';
import { formatDuration } from '@prime/core/format';
import { Icon } from '../../../ui/index.ts';

/** Count shown next to the field label when derivable from the aggregate. */
function fieldCount(agg: TemplateAggregate): number | null {
  switch (agg.type) {
    case 'text': return agg.values.length;
    case 'long_text': return agg.count;
    case 'select':
    case 'multi_select': return agg.counts.reduce((s, x) => s + x.count, 0);
    case 'checkbox': return agg.total;
    default: return null;
  }
}

function Stars({ avg }: { avg: number }) {
  return (
    <span className="rp-stars">
      {Array.from({ length: 5 }, (_, i) => (
        <Icon key={i} name="star" className={`i ${i < Math.round(avg) ? 'is-on' : 'is-off'}`} />
      ))}
    </span>
  );
}

function NoteRow({ dt, dd }: { dt: string; dd: ReactNode }) {
  return (
    <dl className="rp-note__row">
      <dt>{dt}</dt>
      <dd>{dd}</dd>
    </dl>
  );
}

function AggregateCard({ agg }: { agg: TemplateAggregate }) {
  const { t } = useTranslation('reports');
  const count = fieldCount(agg);

  return (
    <div className="rp-card rp-note">
      <div className="rp-note__title">
        <span className="dot c-indigo" />
        {agg.label}
        {count != null && (
          <>
            <span style={{ flex: 1 }} />
            <span className="chip chip--s">{count}</span>
          </>
        )}
      </div>
      {agg.type === 'text' && <NoteRow dt={t('templates.valuesLabel')} dd={agg.values.join(' · ') || '—'} />}
      {agg.type === 'long_text' && <NoteRow dt={t('templates.notesLabel')} dd={t('templates.notes', { count: agg.count })} />}
      {agg.type === 'number' && (
        <>
          <NoteRow dt={t('templates.sumLabel')} dd={`${t('templates.sum', { value: agg.sum })}${agg.unit ? ` ${agg.unit}` : ''}`} />
          <NoteRow dt={t('templates.avgLabel')} dd={t('templates.avg', { value: agg.avg })} />
        </>
      )}
      {(agg.type === 'select' || agg.type === 'multi_select') &&
        (agg.counts.length === 0
          ? <NoteRow dt={agg.label} dd="—" />
          : agg.counts.map((x) => <NoteRow key={x.value} dt={x.value} dd={String(x.count)} />))}
      {agg.type === 'checkbox' && (
        <NoteRow dt={t('templates.trueOfLabel')} dd={t('templates.trueOf', { trueCount: agg.trueCount, total: agg.total })} />
      )}
      {agg.type === 'rating' && (
        <NoteRow
          dt={t('templates.avgLabel')}
          dd={
            <>
              {agg.avg} <Stars avg={agg.avg} />
            </>
          }
        />
      )}
      {agg.type === 'duration' && <NoteRow dt={t('templates.sumLabel')} dd={formatDuration(agg.sumMin)} />}
    </div>
  );
}

export function Templates({ templates }: { templates: TemplateAggregate[] }) {
  const { t } = useTranslation('reports');
  return (
    <div className="rp-card">
      <div className="rp-card__head">
        <span className="rp-card__title">{t('templates.title')}</span>
        <span style={{ flex: 1 }} />
        <span className="rp-card__sub">{t('templates.sub')}</span>
      </div>
      <div className="rp-card__pad rp-notes">
        {templates.length === 0 ? (
          <div
            className="rp-card rp-note"
            style={
              {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-3)',
                fontSize: 'var(--fs-12)',
              } as CSSProperties
            }
          >
            {t('templates.empty')}
          </div>
        ) : (
          templates.map((agg) => <AggregateCard key={agg.fieldId} agg={agg} />)
        )}
      </div>
    </div>
  );
}
