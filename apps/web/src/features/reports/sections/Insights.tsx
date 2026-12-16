// Rule-based insights as i18n sentences with a "based on" footnote.
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { Insight, InsightCode } from '@prime/contracts';
import { formatDuration } from '@prime/core/format';
import { Icon } from '../../../ui/index.ts';

const SIGNED_DELTA = (delta: number): string => (delta >= 0 ? '+' : '') + String(delta);

/** Resolve insight params to display values (formatted numbers, translated reasons). */
function renderParams(
  t: TFunction,
  code: InsightCode,
  params: Record<string, string | number>,
): Record<string, unknown> {
  switch (code) {
    case 'underestimate':
    case 'overestimate':
      return { space: params.space };
    case 'top_skip_reason':
      return { reason: t(`reasons.${params.reason}`) };
    case 'target_gap':
      return {
        space: params.space,
        pct: params.pct,
        actual: formatDuration(Number(params.actual)),
        target: formatDuration(Number(params.target)),
      };
    case 'routine_drop':
      return { routine: params.routine };
    case 'best_hours':
      return { hourStart: params.hourStart };
    case 'completion_change':
      return { delta: SIGNED_DELTA(Number(params.delta)) };
  }
  return {};
}

function basedOnLabel(t: TFunction, basedOn: Insight['basedOn']): string {
  if (typeof basedOn === 'number') return t('insights.basedOnTasks', { count: basedOn });
  return t('insights.basedOnValue', { value: basedOn });
}

/** One insight row: lightbulb + sentence + data-basis footnote. */
function InsightRow({ insight, t }: { insight: Insight; t: TFunction }) {
  return (
    <div className="rp-ins__row">
      <Icon name="lightbulb" />
      <div>
        <span className="rp-ins__text">
          {t(`insights.${insight.code}`, renderParams(t, insight.code, insight.params))}
        </span>
        <span className="rp-ins__foot">{basedOnLabel(t, insight.basedOn)}</span>
      </div>
    </div>
  );
}

/** Insights card; renders nothing when the week produced no insights. */
export function Insights({ insights }: { insights: Insight[] }) {
  const { t } = useTranslation('reports');
  if (insights.length === 0) return null;
  return (
    <div className="rp-card">
      <div className="rp-card__head">
        <span className="rp-card__title">{t('insights.title')}</span>
        <span style={{ flex: 1 }} />
        <span className="rp-card__sub">{t('insights.sub')}</span>
      </div>
      <div className="rp-card__pad rp-ins">
        {insights.map((ins, i) => (
          <InsightRow key={`${ins.code}-${i}`} insight={ins} t={t} />
        ))}
      </div>
    </div>
  );
}
