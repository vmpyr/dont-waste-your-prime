// Reminders property-row editor: mode segmented
// (inherit/custom/none) + ReminderRule rows.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newId, type ReminderRule } from '@prime/contracts';
import { formatDuration } from '@prime/core/format';
import { Icon } from '../../icons/sprite.tsx';
import { Button, IconButton, Select, Switch, TimeInput } from '../../ui/index.ts';

export interface RemindersEditorProps {
  mode: 'inherit' | 'custom' | 'none';
  rules: ReminderRule[];
  onChange: (mode: 'inherit' | 'custom' | 'none', rules: ReminderRule[]) => void;
  /** All-day items use "N days before at HH:MM" anchors. */
  allDay?: boolean;
  /** Inherit-source name, e.g. "Competitive Exam" or "Math". */
  inheritSourceName?: string;
  /** Effective inherited rules for the summary. */
  inheritRules: ReminderRule[];
  /** Inherited summary line when no rules (e.g. "· none"). */
  inheritEmptyLabel: string;
}

export function ruleSummary(rule: ReminderRule, t: (key: string, opts?: object) => string): string {
  if (rule.offsetMin != null) {
    return rule.anchor === 'start'
      ? t('reminders.offsetBeforeStart', { offset: formatDuration(rule.offsetMin) })
      : t('reminders.offsetBeforeDeadline', { offset: formatDuration(rule.offsetMin) });
  }
  return t('reminders.daysBeforeAt', { days: rule.daysBefore ?? 0, time: rule.at ?? '09:00' });
}

export function ruleSub(rule: ReminderRule, t: (key: string, opts?: object) => string): string {
  const anchor = rule.anchor === 'start' ? t('reminders.anchorStart') : t('reminders.anchorDeadline');
  return t('reminders.anchor', { anchor, channels: t('reminders.allChannels') });
}

/** Rule rows editor shared by the drawer and the space/project modals. */
export function ReminderRulesEditor({
  rules,
  onChange,
  allDay = false,
  inheritSummary,
}: {
  rules: ReminderRule[];
  onChange: (rules: ReminderRule[]) => void;
  allDay?: boolean;
  /** Text shown in place of the editor when the list is empty. */
  inheritSummary?: string;
}) {
  const { t } = useTranslation('drawer');
  const [draft, setDraft] = useState<ReminderRule | null>(null);

  function commit(next: ReminderRule): void {
    const exists = rules.some((r) => r.id === next.id);
    onChange(exists ? rules.map((r) => (r.id === next.id ? next : r)) : [...rules, next]);
    setDraft(null);
  }

  return (
    <div className="dr-rule-body">
      <div className="dr-rules">
        {rules.length === 0 && inheritSummary != null && (
          <span className="dr-rem__summary">
            <Icon name="bell" />
            {inheritSummary}
          </span>
        )}
        {rules.map((rule) => (
          <div key={rule.id} className="dr-rule">
            <div className="dr-rule__body">
              <span className="dr-rule__main">{ruleSummary(rule, (k, o) => String(t(k, o as Record<string, unknown>)))}</span>
              <span className="dr-rule__sub">{ruleSub(rule, (k, o) => String(t(k, o as Record<string, unknown>)))}</span>
            </div>
            <IconButton
              icon="trash"
              size="sm"
              label={t('reminders.deleteRule')}
              onClick={() => onChange(rules.filter((r) => r.id !== rule.id))}
            />
          </div>
        ))}
        {draft && (
          <div className="dr-rule">
            <ReminderRuleForm rule={draft} allDay={allDay} onChange={commit} onCancel={() => setDraft(null)} />
          </div>
        )}
      </div>
      <label className="dr-night">
        <Switch
          checked={rules.length > 0 && rules.every((r) => r.allowAtNight)}
          onChange={(checked) => onChange(rules.map((r) => ({ ...r, allowAtNight: checked })))}
          label={t('reminders.allowAtNight')}
        />
        {t('reminders.allowAtNight')}
      </label>
      <Button
        variant="secondary"
        size="sm"
        className="dr-addslot"
        onClick={() =>
          setDraft({
            id: newId(),
            anchor: 'start',
            offsetMin: 60,
            channels: 'all',
            allowAtNight: rules.length > 0 ? rules[0]?.allowAtNight ?? false : false,
          })
        }
      >
        <Icon name="plus" />
        {t('reminders.addRule')}
      </Button>
    </div>
  );
}

function ReminderRuleForm({
  rule,
  allDay,
  onChange,
  onCancel,
}: {
  rule: ReminderRule;
  allDay: boolean;
  onChange: (rule: ReminderRule) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation('drawer');
  const [anchor, setAnchor] = useState<'start' | 'deadline'>(rule.anchor);
  const [offsetText, setOffsetText] = useState(() =>
    rule.offsetMin != null ? formatDuration(rule.offsetMin) : '1h',
  );
  const [daysBefore, setDaysBefore] = useState(rule.daysBefore ?? 1);
  const [at, setAt] = useState(rule.at ?? '09:00');

  function save(): void {
    const offset = parseDurationLike(offsetText);
    const next: ReminderRule =
      offset != null
        ? { id: rule.id, anchor, offsetMin: offset, channels: 'all', allowAtNight: rule.allowAtNight }
        : {
            id: rule.id,
            anchor,
            daysBefore,
            at,
            channels: 'all',
            allowAtNight: rule.allowAtNight,
          };
    onChange(next);
  }

  return (
    <div className="dr-rule__body">
      <div className="dr-inline" style={{ gap: 6, flexWrap: 'wrap' }}>
        <Select
          style={{ width: 96 }}
          value={anchor}
          onChange={(e) => setAnchor(e.target.value as 'start' | 'deadline')}
        >
          <option value="start">{t('reminders.anchorStart')}</option>
          <option value="deadline">{t('reminders.anchorDeadline')}</option>
        </Select>
        {allDay ? (
          <>
            <input
              className="input"
              style={{ width: 44 }}
              type="number"
              min={0}
              value={daysBefore}
              aria-label="Days before"
              onChange={(e) => setDaysBefore(Number(e.target.value))}
            />
            <TimeInput value={at} onChange={setAt} style={{ width: 64 }} />
          </>
        ) : (
          <input
            className="input"
            style={{ width: 72 }}
            value={offsetText}
            aria-label="Offset"
            onChange={(e) => setOffsetText(e.target.value)}
          />
        )}
        <Button size="sm" onClick={save}>
          {t('common.apply')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}

/** Parse "90" | "1h" | "30m" → minutes (kept local to avoid core coupling). */
function parseDurationLike(s: string): number | null {
  const trimmed = s.trim();
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  const h = trimmed.match(/^(\d+(?:\.\d+)?)h?$/i);
  if (h) return Math.round(parseFloat(h[1] ?? '0') * 60);
  const m = trimmed.match(/^(\d+)m$/i);
  if (m) return parseInt(m[1] ?? '0', 10);
  return null;
}

/** The property-row reminders editor (mode buttons + custom rule editor). */
export function RemindersEditor({
  mode,
  rules,
  onChange,
  allDay = false,
  inheritSourceName,
  inheritRules,
  inheritEmptyLabel,
}: RemindersEditorProps) {
  const { t } = useTranslation('drawer');
  const summary =
    inheritRules.length > 0
      ? inheritRules.map((r) => ruleSummary(r, (k, o) => String(t(k, o as Record<string, unknown>)))).join(' + ')
      : inheritEmptyLabel;

  return (
    <div className="dr-rem" style={{ flex: 1, minWidth: 0 }}>
      {mode === 'custom' ? (
        <>
          <span className="dr-rem__head dr-inline">
            <span className="chip chip--reason">
              <Icon name="bell" />
              {t('reminders.custom')}
            </span>
            <Button variant="ghost" size="sm" onClick={() => onChange('inherit', rules)}>
              {t('reminders.inherit')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onChange('none', rules)}>
              {t('common.none')}
            </Button>
          </span>
          <ReminderRulesEditor rules={rules} onChange={(next) => onChange('custom', next)} allDay={allDay} />
        </>
      ) : mode === 'none' ? (
        <>
          <span className="dr-rem__summary">
            <Icon name="bell" />
            {t('common.none')}
          </span>
          <span className="dr-rem__opts">
            <Button variant="ghost" size="sm" onClick={() => onChange('custom', rules)}>
              {t('reminders.custom')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onChange('inherit', rules)}>
              {t('reminders.inherit')}
            </Button>
          </span>
        </>
      ) : (
        <>
          <span className="dr-rem__summary">
            <Icon name="bell" />
            {t('reminders.inheritFrom', { source: inheritSourceName ?? '', summary })}
          </span>
          <span className="dr-rem__opts">
            <Button variant="ghost" size="sm" onClick={() => onChange('custom', rules)}>
              {t('reminders.custom')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onChange('none', rules)}>
              {t('common.none')}
            </Button>
          </span>
        </>
      )}
    </div>
  );
}
