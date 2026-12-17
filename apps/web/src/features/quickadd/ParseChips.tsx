// Parsed-result chip row: Task · "title" · Thu 17 Dec 14:00 · 1h 30m ·
// Exam / Math · P1 · Due Fri · Reminder 1h before.
import { useTranslation } from 'react-i18next';
import type { QuickAddResult, QuickAddToken } from '@prime/core/quickadd';
import { formatDayLabel, formatDuration, formatTime } from '@prime/core/format';
import type { SpaceDTO } from '@prime/contracts';
import { Chip, Icon, PriorityFlag, SpaceChip } from '../../ui/index.ts';

interface ParseChipsProps {
  parsed: QuickAddResult;
  spaces?: SpaceDTO[];
  tz: string;
}

const KIND_ICON = { task: 'check-circle', event: 'calendar', routine: 'repeat' } as const;

export function ParseChips({ parsed, spaces, tz }: ParseChipsProps) {
  const { t } = useTranslation('quickadd');
  const spaceId = (parsed.draft as { spaceId: string }).spaceId;
  const space = spaces?.find((sp) => sp.id === spaceId);
  const projectId = (parsed.draft as { projectId?: string }).projectId;
  const project = space?.projects.find((p) => p.id === projectId) ?? null;

  const datetimeTok = parsed.tokens.find((tok) => tok.type === 'datetime');
  const durationTok = parsed.tokens.find((tok) => tok.type === 'duration');
  const dueTok = parsed.tokens.find((tok) => tok.type === 'due');
  const reminderTokens = parsed.tokens.filter((tok) => tok.type === 'reminder');
  const priorityTok = parsed.tokens.find((tok) => tok.type === 'priority');
  const recurTok = parsed.tokens.find((tok) => tok.type === 'recurrence');

  return (
    <div className="qa-parse-row" data-testid="qa-chips">
      <Chip>
        <Icon name={KIND_ICON[parsed.kind]} />
        {t(`kind.${parsed.kind}`)}
      </Chip>

      {parsed.title && <Chip className="qa-chip-title">{parsed.title}</Chip>}

      {datetimeTok && <DateTimeChip token={datetimeTok} tz={tz} kind={parsed.kind} />}

      {durationTok && (
        <Chip>
          <Icon name="hourglass" />
          {formatDuration(durationTok.value as number)}
        </Chip>
      )}

      {space && <SpaceChip color={space.color} projectColor={project?.color} name={space.name} project={project?.name} />}

      {priorityTok && <PriorityFlag priority={priorityTok.value as 1 | 2 | 3 | 4} />}

      {dueTok && dueTok.valid && (
        <Chip className="chip--deadline">
          <Icon name="flag" />
          {t('dueChip', { day: formatDayLabel((dueTok.value as { date: string }).date) })}
        </Chip>
      )}

      {reminderTokens.map((tok, i) => (
        <Chip key={i}>
          <Icon name="bell" />
          {t('reminderChip', { offset: formatDuration((tok.value as { offsetMin: number }).offsetMin) })}
        </Chip>
      ))}

      {recurTok && recurTok.valid && <RecurrenceChip token={recurTok} />}
    </div>
  );
}

function DateTimeChip({ token, tz, kind }: { token: QuickAddToken; tz: string; kind: QuickAddResult['kind'] }) {
  const { t } = useTranslation('quickadd');
  const value = token.value as { start: number; end?: number; date: string; allDay?: boolean };
  if (value.allDay) {
    if (kind === 'task') {
      // A bare date in a task becomes a deadline, not a schedule — flag it.
      return (
        <Chip className="chip--deadline">
          <Icon name="flag" />
          {t('dueChip', { day: formatDayLabel(value.date) })}
        </Chip>
      );
    }
    return (
      <Chip>
        <Icon name="clock" />
        {formatDayLabel(value.date)}
      </Chip>
    );
  }
  return (
    <Chip>
      <Icon name="clock" />
      {t('datetimeChip', {
        day: formatDayLabel(value.date),
        time: formatTime(value.start, tz),
      })}
    </Chip>
  );
}

function RecurrenceChip({ token }: { token: QuickAddToken }) {
  const { t } = useTranslation('quickadd');
  const value = token.value as { preset?: 'daily' | 'weekdays' | 'weekly'; weekdays?: number[]; raw?: string };
  if (!value.preset) return null;
  const label =
    value.preset === 'daily'
      ? t('recur.daily')
     : value.preset === 'weekdays'
        ? t('recur.weekdays')
       : t('recur.weekly', { days: (value.weekdays ?? []).map(weekdayAbbr).join(', ') });
  return (
    <Chip className="chip--deadline">
      <Icon name="repeat" />
      {label}
    </Chip>
  );
}

const WEEKDAY_ABBR = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
function weekdayAbbr(w: number): string {
  return WEEKDAY_ABBR[w - 1] ?? '';
}
