// Space modal: create/edit calendar or goal. Handles the goal-only
// projects list (add/remove), weekly target, default reminders, archive.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  newId,
  type IconName,
  type PaletteColor,
  type SpaceDTO,
  type SpaceKind,
} from '@prime/contracts';
import { useAction } from '../../api/actions.ts';
import { useSpaces } from '../../hooks/useQueries.ts';
import { Icon } from '../../icons/sprite.tsx';
import { Button, Dialog, Input, Select, Switch } from '../../ui/index.ts';
import {
  createSpaceAction,
  patchSpaceAction,
  archiveSpaceAction,
  restoreSpaceAction,
  deleteSpaceAction,
  createProjectAction,
  patchProjectAction,
  deleteProjectAction,
} from './actions.ts';
import { PALETTE, SPACE_ICONS } from './palette.ts';
import { Stepper } from './bits.tsx';
import { ReminderRulesEditor } from './RemindersEditor.tsx';
import { useDrawerFeature } from './state.ts';

interface ProjectRow {
  id: string | null;
  name: string;
  color: PaletteColor;
}

export function SpaceModal() {
  const { t } = useTranslation('drawer');
  const modal = useDrawerFeature((s) => s.spaceModal);
  const close = useDrawerFeature((s) => s.closeSpaceModal);
  const { data: spaces = [] } = useSpaces();
  const createSpace = useAction(createSpaceAction);
  const patchSpace = useAction(patchSpaceAction);
  const archiveSpace = useAction(archiveSpaceAction);
  const restoreSpace = useAction(restoreSpaceAction);
  const deleteSpace = useAction(deleteSpaceAction);
  const createProject = useAction(createProjectAction);
  const patchProject = useAction(patchProjectAction);
  const deleteProject = useAction(deleteProjectAction);

  const existing: SpaceDTO | undefined = modal && modal.spaceId !== 'new' ? spaces.find((s) => s.id === modal.spaceId) : undefined;

  const [kind, setKind] = useState<SpaceKind>('calendar');
  const [name, setName] = useState('');
  const [color, setColor] = useState<PaletteColor>('indigo');
  const [icon, setIcon] = useState<IconName>('home');
  const [targetHours, setTargetHours] = useState(10);
  const [noTarget, setNoTarget] = useState(false);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [reminderRules, setReminderRules] = useState<SpaceDTO['defaultReminders']>([]);
  const [confirmArchive, setConfirmArchive] = useState(false);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!modal) return;
    if (existing) {
      setKind(existing.kind);
      setName(existing.name);
      setColor(existing.color);
      setIcon(existing.icon as IconName);
      setNoTarget(existing.weeklyTargetMin == null);
      setTargetHours(existing.weeklyTargetMin != null ? Math.round(existing.weeklyTargetMin / 60) : 10);
      setReminderRules(existing.defaultReminders);
      setProjects(existing.projects.map((p) => ({ id: p.id, name: p.name, color: p.color })));
    } else {
      setKind('calendar');
      setName('');
      setColor('indigo');
      setIcon('home');
      setNoTarget(true);
      setTargetHours(10);
      setReminderRules([]);
      setProjects([]);
    }
  }, [modal, existing]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const isEdit = !!existing;
  const isArchived = existing?.archivedAt != null;
  const canSave = name.trim().length > 0;

  if (!modal) return null;

  function save(): void {
    const body = {
      name: name.trim(),
      color,
      icon,
      visible: existing?.visible ?? true,
      weeklyTargetMin: kind === 'goal' && !noTarget ? targetHours * 60 : null,
      defaultReminders: reminderRules,
    };
    if (!isEdit) {
      const spaceId = newId();
      createSpace.run({ body: { ...body, id: spaceId, kind } });
      for (const p of projects) {
        if (p.name.trim()) {
          createProject.run({ params: { id: spaceId }, body: { id: p.id ?? newId(), name: p.name.trim(), color: p.color } });
        }
      }
    } else {
      patchSpace.run({ params: { id: existing?.id ?? '' }, body });
      for (const p of projects) {
        if (p.id && p.name.trim()) {
          patchProject.run({ params: { id: p.id }, body: { name: p.name.trim(), color: p.color } });
        } else if (p.name.trim()) {
          createProject.run({ params: { id: existing?.id ?? '' }, body: { id: newId(), name: p.name.trim(), color: p.color } });
        }
      }
      const removed = (existing?.projects ?? []).filter((ep) => !projects.some((p) => p.id === ep.id));
      for (const rp of removed) {
        deleteProject.run({ params: { id: rp.id }, spaceId: existing?.id ?? '', snapshot: rp });
      }
    }
    close();
  }

  return (
    <Dialog
      open={!!modal}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={isEdit ? t('space.editSpace', { name: existing?.name ?? '' }) : t('space.newSpace')}
      width={560}
      footer={
        <div className="dr-dfoot" style={{ width: '100%' }}>
          <div className="dr-dfoot__left">
            {isEdit && !isArchived && (
              <Button variant="danger-ghost" size="sm" onClick={() => setConfirmArchive(true)}>
                <Icon name="archive" />
                {t('space.archiveAction')}
              </Button>
            )}
            {isEdit && isArchived && (
              <>
                <Button variant="secondary" size="sm" onClick={() => restoreSpace.run({ params: { id: existing?.id ?? '' }, body: {} })}>
                  {t('common.restore')}
                </Button>
                <Button
                  variant="danger-ghost"
                  size="sm"
                  onClick={() => {
                    deleteSpace.run({ params: { id: existing?.id ?? '' }, snapshot: existing });
                    close();
                  }}
                >
                  {t('common.delete')}
                </Button>
              </>
            )}
          </div>
          <span className="dr-inline">
            <Button variant="secondary" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" disabled={!canSave} onClick={save}>
              {t('common.save')}
            </Button>
          </span>
        </div>
      }
    >
      <div className="field">
        <label className="field__label">{t('space.type')}</label>
        {!isEdit ? (
          <>
            <div className="segmented" style={{ width: '100%' }}>
              {(['calendar', 'goal'] as const).map((k) => (
                <button
                  key={k}
                  className={['segmented__item', k === kind && 'is-active'].filter(Boolean).join(' ')}
                  style={{ flex: 1 }}
                  onClick={() => setKind(k)}
                >
                  {t(`space.${k}`)}
                </button>
              ))}
            </div>
            <span className="field__help">{t('space.typeHint')}</span>
          </>
        ) : (
          <span className="chip chip--reason">{t(`space.${existing?.kind ?? "calendar"}`)}</span>
        )}
      </div>
      <div className="field">
        <label className="field__label">{t('space.name')}</label>
        <Input className="input" value={name} placeholder={t('space.namePlaceholder')} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label className="field__label">{t('space.color')}</label>
        <div className="dr-swatches">
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              className={['swatch', `c-${c}`, c === color && 'swatch--selected'].filter(Boolean).join(' ')}
              onClick={() => setColor(c)}
            />
          ))}
        </div>
      </div>
      <div className="field">
        <label className="field__label">{t('space.icon')}</label>
        <div className="dr-icons">
          {SPACE_ICONS.map((ic) => (
            <button
              key={ic}
              type="button"
              className={['dr-icon', ic === icon && 'is-active'].filter(Boolean).join(' ')}
              aria-label={ic}
              onClick={() => setIcon(ic)}
            >
              <Icon name={ic} />
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label className="field__label">{t('space.weeklyTarget')}</label>
        {kind === 'goal' ? (
          <div className="dr-target">
            <Stepper value={targetHours} onChange={setTargetHours} label="hours" disabled={noTarget} />
            <span className="text-2">{t('space.hoursPerWeek')}</span>
            <span style={{ flex: 1 }} />
            <Switch checked={noTarget} onChange={setNoTarget} label={t('space.noTarget')} />
            <span className="fs-12 text-3">{t('space.noTarget')}</span>
          </div>
        ) : (
          <div className="dr-target">
            <span className="fs-13 text-2">{t('space.calendarsDontTrack')}</span>
            <span style={{ flex: 1 }} />
            <Switch checked disabled onChange={() => {}} label={t('space.noTarget')} />
          </div>
        )}
        <span className="field__help">{t('space.targetHint')}</span>
      </div>
      <div className="field">
        <label className="field__label">{t('space.defaultReminders')}</label>
        <span className="field__help">{isEdit && existing?.kind === 'calendar' ? t('space.defaultRemindersEventHint') : t('space.defaultRemindersTaskHint')}</span>
        <ReminderRulesEditor
          rules={reminderRules}
          onChange={setReminderRules}
          allDay={existing?.kind === 'calendar'}
          inheritSummary={t('reminders.noDefault')}
        />
      </div>
      {kind === 'goal' && (
        <div className="field">
          <label className="field__label">{t('space.projects')}</label>
          <div className="dr-projects">
            {projects.map((project, index) => (
              <div key={index} className="dr-project">
                <span className={`dot c-${project.color}`} />
                <Input
                  className="input"
                  style={{ flex: 1 }}
                  value={project.name}
                  placeholder={t('space.projectNamePlaceholder')}
                  onChange={(e) => updateProject(projects, setProjects, index, { name: e.target.value })}
                />
                <Select
                  style={{ width: 92 }}
                  value={project.color}
                  onChange={(e) => updateProject(projects, setProjects, index, { color: e.target.value as PaletteColor })}
                >
                  {PALETTE.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
                <Button variant="ghost" size="sm" icon onClick={() => setProjects(projects.filter((_, i) => i !== index))}>
                  <Icon name="x" />
                </Button>
              </div>
            ))}
            <Button
              className="dr-project dr-project--new"
              onClick={() => setProjects([...projects, { id: null, name: '', color: nextColor(projects) }])}
            >
              <Icon name="plus" />
              {t('space.addProject')}
            </Button>
          </div>
        </div>
      )}
      {confirmArchive && existing && (
        <Dialog
          open
          onOpenChange={setConfirmArchive}
          title={t('space.archiveConfirmTitle', { name: existing.name })}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmArchive(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  archiveSpace.run({ params: { id: existing.id }, body: {} });
                  setConfirmArchive(false);
                  close();
                }}
              >
                <Icon name="archive" />
                {t('space.archiveAction')}
              </Button>
            </>
          }
        >
          <p>{t('space.archiveConfirmBody')}</p>
        </Dialog>
      )}
    </Dialog>
  );
}

function updateProject(
  list: ProjectRow[],
  set: (rows: ProjectRow[]) => void,
  index: number,
  patch: Partial<ProjectRow>,
): void {
  set(list.map((p, i) => (i === index ? { ...p, ...patch } : p)));
}

function nextColor(list: ProjectRow[]): PaletteColor {
  const used = new Set(list.map((p) => p.color));
  return PALETTE.find((c) => !used.has(c)) ?? 'blue';
}
