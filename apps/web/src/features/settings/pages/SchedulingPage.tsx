// Scheduling: suggestion buffers, missed/late thresholds, reflection
// slider, hidden-as-busy, and learning toggles/thresholds.
import { useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { Priority } from '@prime/contracts';
import { useSettings } from '../../../hooks/useQueries.ts';
import { useOnline } from '../../../hooks/useOnline.ts';
import { Switch } from '../../../ui/index.ts';
import { Row, SaveStatus, Section } from '../controls.tsx';
import { useSettingsPatch } from '../useSettingsPatch.ts';
import '../settings.css';

// st-slider has no global primitive stylesheet, so the threshold control
// wires its own pointer handlers.
function ThresholdSlider({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const frac = (value - 0.1) / 0.4;
  const pct = `${frac * 100}%`;

  function update(clientX: number): void {
    const el = trackRef.current;
    if (!el || disabled) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onChange(Math.round((0.1 + ratio * 0.4) * 100) / 100);
  }

  return (
    <div>
      <div
        ref={trackRef}
        className="st-slider"
        style={{ '--v': pct } as CSSProperties}
        onPointerDown={(e) => update(e.clientX)}
        onPointerMove={(e) => e.buttons > 0 && update(e.clientX)}
      >
        <span className="st-slider__track" />
        <span className="st-slider__fill" />
        <span className="st-slider__thumb" />
        <span className="st-slider__ticks">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} />
          ))}
        </span>
      </div>
      <div className="st-slider__range">
        <span>10%</span>
        <span className="st-slider__val">±{Math.round(value * 100)}%</span>
        <span>50%</span>
      </div>
    </div>
  );
}

const MINUTE_OPTIONS: { value: number; label: string }[] = [
  { value: 5, label: '5 min' },
  { value: 10, label: '10 min' },
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
];

const HOUR_OPTIONS: { value: number; label: string }[] = [
  { value: 60, label: '1h' },
  { value: 120, label: '2h' },
  { value: 240, label: '4h' },
  { value: 360, label: '6h' },
  { value: 720, label: '12h' },
];

export function SchedulingPage() {
  const { t } = useTranslation('settings');
  const { data: settings } = useSettings();
  const { patch, saving } = useSettingsPatch();
  const online = useOnline();
  const s = settings;

  return (
    <>
      <Section title={t('scheduling.section')} status={<SaveStatus saving={saving} online={online} />} />

      <Row label={t('scheduling.estimate')} desc={t('scheduling.estimateDesc')}>
        <select className="select" value={s?.defaultEstimateMin ?? 60} disabled={!online} onChange={(e) => patch({ defaultEstimateMin: Number(e.target.value) })}>
          {HOUR_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('scheduling.priority')} desc={t('scheduling.priorityDesc')}>
        <select className="select" value={s?.defaultPriority ?? 3} disabled={!online} onChange={(e) => patch({ defaultPriority: Number(e.target.value) as Priority })}>
          {[1, 2, 3, 4].map((p) => (
            <option key={p} value={p}>
              P{p}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('scheduling.buffer')} desc={t('scheduling.bufferDesc')}>
        <select className="select" value={s?.bufferMin ?? 10} disabled={!online} onChange={(e) => patch({ bufferMin: Number(e.target.value) })}>
          {MINUTE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('scheduling.missedGrace')} desc={t('scheduling.missedGraceDesc')}>
        <select className="select" value={s?.missedGraceMin ?? 30} disabled={!online} onChange={(e) => patch({ missedGraceMin: Number(e.target.value) })}>
          {MINUTE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('scheduling.latePrefill')} desc={t('scheduling.latePrefillDesc')}>
        <select className="select" value={s?.latePrefillMin ?? 360} disabled={!online} onChange={(e) => patch({ latePrefillMin: Number(e.target.value) })}>
          {HOUR_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('scheduling.autoSkip')} desc={t('scheduling.autoSkipDesc')}>
        <select className="select" value={s?.autoSkipAfterMin ?? 1440} disabled={!online} onChange={(e) => patch({ autoSkipAfterMin: Number(e.target.value) })}>
          {[720, 1440, 2880].map((m) => (
            <option key={m} value={m}>
              {m === 720 ? '12h' : m === 1440 ? '24h' : '2 days'}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('scheduling.reflection')} desc={t('scheduling.reflectionDesc')}>
        <ThresholdSlider
          value={s?.reflectionThreshold ?? 0.25}
          disabled={!online}
          onChange={(v) => patch({ reflectionThreshold: v })}
        />
      </Row>
      <Row label={t('scheduling.hiddenAsBusy')} desc={t('scheduling.hiddenAsBusyDesc')}>
        <Switch checked={s?.hiddenAsBusy ?? true} onChange={(v) => patch({ hiddenAsBusy: v })} disabled={!online} label={t('scheduling.hiddenAsBusy')} />
      </Row>

      <Section title={t('scheduling.sectionLearn')} />
      <Row label={t('scheduling.learnHistory')} desc={t('scheduling.learnHistoryDesc')}>
        <Switch checked={s?.learnFromHistory ?? true} onChange={(v) => patch({ learnFromHistory: v })} disabled={!online} label={t('scheduling.learnHistory')} />
      </Row>
      <Row label={t('scheduling.learnRejections')} desc={t('scheduling.learnRejectionsDesc')}>
        <Switch checked={s?.learnFromRejections ?? true} onChange={(v) => patch({ learnFromRejections: v })} disabled={!online} label={t('scheduling.learnRejections')} />
      </Row>
      <Row label={t('scheduling.learnMinWindow')} desc={t('scheduling.learnMinWindowDesc')}>
        <select className="select" value={s?.learnMinWindowMin ?? 30} disabled={!online} onChange={(e) => patch({ learnMinWindowMin: Number(e.target.value) })}>
          {MINUTE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('scheduling.learnHits')} desc={t('scheduling.learnHitsDesc')}>
        <select className="select" value={s?.learnHits ?? 3} disabled={!online} onChange={(e) => patch({ learnHits: Number(e.target.value) })}>
          {[2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('scheduling.learnWeeks')} desc={t('scheduling.learnWeeksDesc')}>
        <select className="select" value={s?.learnWeeks ?? 4} disabled={!online} onChange={(e) => patch({ learnWeeks: Number(e.target.value) })}>
          {[2, 3, 4, 6, 8].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </Row>
    </>
  );
}
