// Sidebar feature barrel. Import `register()` at boot (providers.tsx) to mount
// the sidebar slot; individual components are exported for tests/reuse.
export { register } from './register.tsx';
export { Sidebar } from './Sidebar.tsx';
export { MiniMonth } from './MiniMonth.tsx';
export { SpacesTree } from './SpacesTree.tsx';
export { UnscheduledPanel } from './UnscheduledPanel.tsx';
export { UpcomingPanel } from './UpcomingPanel.tsx';
export { OverduePanel } from './OverduePanel.tsx';
export { groupUnscheduled, sortBacklog, weekStartOf, weekPeriodKey, type BacklogSort, type RoutineGroup } from './backlog.ts';
export { classifyOverdue, groupOverdue, autoSkipRemaining, type OverdueGroup, type OverdueGroups } from './overdue.ts';
export { toggleSpaceVisibilityById } from './actions.ts';
