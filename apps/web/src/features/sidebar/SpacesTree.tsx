// Spaces tree: goals/calendars with expandable projects, eye visibility
// toggles (optimistic + offline-capable), weekly target progress rings and a
// hover ⋯ menu (edit / hide / new project / archive).
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SpaceDTO, SpaceTarget } from '@prime/contracts';
import { formatDuration } from '@prime/core';
import { useAction } from '../../api/actions.ts';
import { blockColorProps, colorProps } from '../../lib/color.ts';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { Button, EmptyState, Icon, Menu, Popover, Tooltip, type IconName } from '../../ui/index.ts';
import { toggleSpaceVisibilityAction, toggleProjectVisibilityAction, archiveSpaceSidebarAction } from './actions.ts';
import { useTargets } from './useQueries.ts';
import { weekStartOf } from './backlog.ts';
import { openProjectModalGuarded, openSpaceModalGuarded } from './guards.ts';

// Progress ring geometry (viewBox 18×18, stroke 2.5).
const RING_R = 6.75;
const RING_C = 2 * Math.PI * RING_R;

function pct(done: number, target: number): number {
  return target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;
}

export function SpacesTree() {
  const { t } = useTranslation('sidebar');
  const { data: spaces, isLoading, isError, refetch } = useSpaces();
  const { data: settings } = useSettings();
  const tz = settings?.timezone ?? 'UTC';
  const weekStart = settings?.weekStart ?? 1;
  const today = useMemo(() => Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString(), [tz]);
  const weekStartDate = useMemo(() => weekStartOf(today, weekStart), [today, weekStart]);
  const { data: targets } = useTargets(weekStartDate);

  const toggleSpace = useAction(toggleSpaceVisibilityAction);
  const toggleProject = useAction(toggleProjectVisibilityAction);
  const archive = useAction(archiveSpaceSidebarAction);

  const [collapsed, setCollapsed] = useState(false);
  const [collapsedGoals, setCollapsedGoals] = useState<Set<string>>(new Set());
  const showError = isError && !spaces;

  const list = useMemo(
    () =>
      (spaces ?? [])
        .filter((s) => s.archivedAt == null)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [spaces],
  );
  const targetBySpace = useMemo(
    () => new Map((targets?.spaces ?? []).map((s) => [s.spaceId, s])),
    [targets],
  );

  return (
    <>
      <div className="side-group">
        {t('spaces.title')}
        <button
          type="button"
          className="sb-spaces-toggle"
          aria-label={collapsed ? t('spaces.expand') : t('spaces.collapse')}
          onClick={() => setCollapsed((c) => !c)}
        >
          <Icon name={collapsed ? 'chevron-right' : 'chevron-down'} />
        </button>
        <Button variant="ghost" size="sm" icon aria-label={t('spaces.newSpace')} onClick={() => void openSpaceModalGuarded('new')}>
          <Icon name="plus" />
        </Button>
      </div>

      {!collapsed && showError && (
        <div className="banner banner--error sb-banner">
          <Icon name="alert-circle" />
          <div className="banner__body">
            <span className="banner__title">{t('error')}</span>
            <div className="banner__actions">
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                {t('retry')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {!collapsed && !isLoading && !showError && list.length === 0 && (
        <EmptyState
          icon="layers"
          title={t('empty.spacesTitle')}
          hint={t('empty.spacesHint')}
          action={
            <Button variant="primary" size="sm" onClick={() => void openSpaceModalGuarded('new')}>
              {t('empty.newSpace')}
            </Button>
          }
        />
      )}

      {!collapsed &&
        !isLoading &&
        !showError &&
        list.map((space, index) => (
          <SpaceRow
            key={space.id}
            space={space}
            index={index}
            target={targetBySpace.get(space.id)}
            expanded={!collapsedGoals.has(space.id)}
            onToggleExpand={() =>
              setCollapsedGoals((prev) => {
                const next = new Set(prev);
                if (next.has(space.id)) next.delete(space.id);
                else next.add(space.id);
                return next;
              })
            }
            onToggle={() => toggleSpace.run({ params: { id: space.id }, body: { visible: !space.visible } })}
            onArchive={() => archive.run({ params: { id: space.id } })}
            onToggleProject={(projectId, visible) =>
              toggleProject.run({ params: { id: projectId }, body: { visible } })
            }
          />
        ))}
    </>
  );
}

function SpaceRow({
  space,
  index,
  target,
  expanded,
  onToggleExpand,
  onToggle,
  onArchive,
  onToggleProject,
}: {
  space: SpaceDTO;
  index: number;
  target: SpaceTarget | undefined;
  expanded: boolean;
  onToggleExpand: () => void;
  onToggle: () => void;
  onArchive: () => void;
  onToggleProject: (projectId: string, visible: boolean) => void;
}) {
  const { t } = useTranslation('sidebar');
  const [menuOpen, setMenuOpen] = useState(false);
  const shortcut = index + 1 <= 9 ? String(index + 1) : undefined;
  const hasProjects = space.projects.length > 0;
  const goalTarget = target?.target ?? 0;
  const done = target?.done ?? 0;
  const planned = target?.planned ?? 0;
  const donePct = pct(done, goalTarget);
  const plannedPct = pct(planned, goalTarget);
  // Calendar spaces have no weekly target; only goal spaces render the ring.
  const tooltipLabel = t('spaces.targetTooltip', {
    done: formatDuration(done),
    planned: formatDuration(planned),
    target: formatDuration(goalTarget),
  });

  const cp = colorProps(space.color);

  return (
    <>
      <div
        className={[
          'space-row',
          cp.className,
          !space.visible && 'space-row--hidden',
          menuOpen && 'is-shown',
        ]
          .filter(Boolean)
          .join(' ')}
        style={cp.style}
      >
        <span className="swatch swatch--sm">
          <Icon name={space.icon as IconName} className="sb-swatch-icon" />
        </span>
        <span className="space-row__name">{space.name}</span>
        <span className="sb-space-actions">
          <button
            type="button"
            className="space-row__eye"
            aria-label={space.visible ? t('spaces.hide') : t('spaces.show')}
            onClick={onToggle}
          >
            <Icon name={space.visible ? 'eye' : 'eye-off'} />
          </button>
          <Popover
            open={menuOpen}
            onOpenChange={setMenuOpen}
            placement="bottom-end"
            trigger={
              <button type="button" className="sb-space-more" aria-label={t('spaces.more')}>
                <Icon name="more-horizontal" />
              </button>
            }
            content={
              <Menu
                className="sb-space-menu"
                items={[
                  { id: 'edit', icon: 'edit', label: t('spaces.edit'), onSelect: () => void openSpaceModalGuarded(space.id) },
                  {
                    id: 'toggle',
                    icon: space.visible ? 'eye-off' : 'eye',
                    label: space.visible ? t('spaces.hide') : t('spaces.show'),
                    shortcut,
                    onSelect: onToggle,
                  },
                  ...(space.kind === 'goal'
                    ? [
                        {
                          id: 'project',
                          icon: 'plus' as const,
                          label: t('spaces.addProject'),
                          onSelect: () => void openProjectModalGuarded(space.id, 'new'),
                        },
                      ]
                    : []),
                  { id: 'archive', icon: 'archive', label: t('spaces.archive'), danger: true, onSelect: onArchive },
                ]}
              />
            }
          />
        </span>
        {target != null && target.target != null && (
          <Tooltip label={tooltipLabel} delay={150} placement="top">
            {/* Focusable non-interactive indicator: Tab exposes the target tooltip. */}
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
            <span className="sb-tprog-ring" role="img" tabIndex={0} aria-label={tooltipLabel}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <circle className="sb-tprog-ring__track" cx="9" cy="9" r={RING_R} />
                {plannedPct > donePct && (
                  <circle
                    className="sb-tprog-ring__planned"
                    cx="9"
                    cy="9"
                    r={RING_R}
                    strokeDasharray={RING_C}
                    strokeDashoffset={RING_C * (1 - plannedPct / 100)}
                    transform="rotate(-90 9 9)"
                  />
                )}
                {donePct > 0 && (
                  <circle
                    className="sb-tprog-ring__done"
                    cx="9"
                    cy="9"
                    r={RING_R}
                    strokeDasharray={RING_C}
                    strokeDashoffset={RING_C * (1 - donePct / 100)}
                    transform="rotate(-90 9 9)"
                  />
                )}
              </svg>
            </span>
          </Tooltip>
        )}
        {hasProjects && (
          <button
            type="button"
            className="space-row__chev"
            aria-label={expanded ? t('spaces.collapseGoal') : t('spaces.expandGoal')}
            onClick={onToggleExpand}
          >
            <Icon name={expanded ? 'chevron-down' : 'chevron-right'} />
          </button>
        )}
      </div>
      {hasProjects &&
        expanded &&
        space.visible &&
        space.projects
          .slice()
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((project) => {
            const cp = blockColorProps(space.color, project.color);
            return (
              <div
                key={project.id}
                className={[
                  'space-row',
                  'space-row--project',
                  cp.className,
                  !project.visible && 'space-row--hidden',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={cp.style}
              >
                <span className="pbar" />
                <span className="space-row__name">{project.name}</span>
                <span className="sb-space-actions">
                  <button
                    type="button"
                    className="space-row__eye"
                    aria-label={project.visible ? t('spaces.hide') : t('spaces.show')}
                    onClick={() => onToggleProject(project.id, !project.visible)}
                  >
                    <Icon name={project.visible ? 'eye' : 'eye-off'} />
                  </button>
                </span>
              </div>
            );
          })}
    </>
  );
}
