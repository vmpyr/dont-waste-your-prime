// Sidebar shell: the three tabs (Unscheduled / Upcoming / Overdue) take the
// primary region; the mini-month + spaces tree sit in the bottom region with
// the footer links pinned beneath them (mirrors the shell layout).
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { useSpaces, useSettings } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { useUi } from '../../state/ui.ts';
import { isBacklogCandidate, taskSpaceVisible } from './backlog.ts';
import { useOverdueTasks, useUnscheduledTasks } from './useQueries.ts';
import { UnscheduledPanel } from './UnscheduledPanel.tsx';
import { UpcomingPanel } from './UpcomingPanel.tsx';
import { OverduePanel } from './OverduePanel.tsx';
import { MiniMonth } from './MiniMonth.tsx';
import { SpacesTree } from './SpacesTree.tsx';
import { SideFooter } from './SideFooter.tsx';

function TabButton({
  active,
  danger,
  showBadge,
  count,
  label,
  onClick,
}: {
  active: boolean;
  danger?: boolean;
  showBadge?: boolean;
  count?: number;
  label: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={['tab', active && 'is-active'].filter(Boolean).join(' ')}
      onClick={onClick}
    >
      {label}
      {showBadge && count != null && (
        <span className={['badge', 'badge--count', danger && 'badge--danger', 'tab__badge'].filter(Boolean).join(' ')}>
          {count}
        </span>
      )}
    </button>
  );
}

export function Sidebar() {
  const { t } = useTranslation('sidebar');
  const tab = useUi((s) => s.sidebarTab);
  const setTab = useUi((s) => s.setSidebarTab);
  const { data: spaces } = useSpaces();
  const { data: unscheduled } = useUnscheduledTasks();
  const { data: overdue } = useOverdueTasks();
  const { data: settings } = useSettings();
  const now = useNow(60_000);
  const scrollRef = useRef<HTMLDivElement>(null);

  const missedGraceMin = settings?.missedGraceMin ?? 30;
  const unscheduledCount = (unscheduled ?? []).filter(
    (task) => taskSpaceVisible(task, spaces) && isBacklogCandidate(task, now, missedGraceMin),
  ).length;
  const overdueCount = (overdue ?? []).filter((task) => taskSpaceVisible(task, spaces)).length;

  return (
    <div className="sb">
      <div className="sb-tabpanel">
        <div className="side-tabs">
          <TabButton active={tab === 'unscheduled'} showBadge count={unscheduledCount} label={t('tab.unscheduled')} onClick={() => setTab('unscheduled')} />
          <TabButton active={tab === 'upcoming'} label={t('tab.upcoming')} onClick={() => setTab('upcoming')} />
          <TabButton active={tab === 'overdue'} danger showBadge count={overdueCount} label={t('tab.overdue')} onClick={() => setTab('overdue')} />
        </div>
        <div className="sb-tabpanel__scroll sb-tabpanel__scroll--fade" ref={scrollRef}>
          {tab === 'unscheduled' && <UnscheduledPanel scrollRef={scrollRef} />}
          {tab === 'upcoming' && <UpcomingPanel />}
          {tab === 'overdue' && <OverduePanel />}
        </div>
      </div>
      <div className="sb-bottom">
        <div className="sb-bottom__scroll sb-bottom__scroll--fade">
          <MiniMonth />
          <SpacesTree />
        </div>
        <SideFooter />
      </div>
    </div>
  );
}
