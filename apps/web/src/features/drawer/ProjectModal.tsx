// Project modal: name, color, weekly target, reminders; parent goal
// is fixed by the URL space (the contract has no project-move endpoint).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newId, type PaletteColor, type ReminderRule, type SpaceDTO } from '@prime/contracts';
import { useAction } from '../../api/actions.ts';
import { useSpaces } from '../../hooks/useQueries.ts';
import { Button, Dialog, Input, Select, Switch } from '../../ui/index.ts';
import { createProjectAction, patchProjectAction } from './actions.ts';
import { PALETTE } from './palette.ts';
import { Stepper } from './bits.tsx';
import { ReminderRulesEditor } from './RemindersEditor.tsx';
import { useDrawerFeature } from './state.ts';

export function ProjectModal() {
  const { t } = useTranslation('drawer');
  const modal = useDrawerFeature((s) => s.projectModal);
  const close = useDrawerFeature((s) => s.closeProjectModal);
  const { data: spaces = [] } = useSpaces();
  const createProject = useAction(createProjectAction);
  const patchProject = useAction(patchProjectAction);

  const space: SpaceDTO | undefined = modal ? spaces.find((s) => s.id === modal.spaceId) : undefined;
  const existing =
    modal && modal.projectId !== 'new' ? space?.projects.find((p) => p.id === modal.projectId) : undefined;

  const [name, setName] = useState('');
  const [color, setColor] = useState<PaletteColor>('blue');
  const [targetHours, setTargetHours] = useState(5);
  const [noTarget, setNoTarget] = useState(true);
  const [reminders, setReminders] = useState<ReminderRule[]>([]);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!modal) return;
    if (existing) {
      setName(existing.name);
      setColor(existing.color);
      setNoTarget(existing.weeklyTargetMin == null);
      setTargetHours(existing.weeklyTargetMin != null ? Math.round(existing.weeklyTargetMin / 60) : 5);
      setReminders(existing.defaultReminders);
    } else {
      setName('');
      setColor('blue');
      setNoTarget(true);
      setTargetHours(5);
      setReminders([]);
    }
  }, [modal, existing]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!modal) return null;

  const isEdit = !!existing;

  const save = (): void => {
    const body = {
      name: name.trim(),
      color,
      weeklyTargetMin: noTarget ? null : targetHours * 60,
      defaultReminders: reminders,
      visible: existing?.visible ?? true,
    };
    if (isEdit) {
      patchProject.run({ params: { id: existing?.id ?? '' }, body });
    } else {
      createProject.run({ params: { id: modal.spaceId }, body: { ...body, id: newId() } });
    }
    close();
  }

  return (
    <Dialog
      open={!!modal}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={isEdit ? t('project.editProject') : t('project.newProject')}
      width={560}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" disabled={name.trim().length === 0} onClick={save}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="field">
        <label className="field__label">{t('space.name')}</label>
        <Input className="input" value={name} placeholder={t('space.projectNamePlaceholder')} onChange={(e) => setName(e.target.value)} />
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
        <span className="field__help">{t('project.colorHint')}</span>
      </div>
      <div className="field">
        <label className="field__label">{t('space.weeklyTarget')}</label>
        <div className="dr-target">
          <Stepper value={targetHours} onChange={setTargetHours} label="hours" disabled={noTarget} />
          <span className="text-2">{t('space.hoursPerWeek')}</span>
          <span style={{ flex: 1 }} />
          <Switch checked={noTarget} onChange={setNoTarget} label={t('space.noTarget')} />
          <span className="fs-12 text-3">{t('space.noTarget')}</span>
        </div>
      </div>
      <div className="field">
        <label className="field__label">{t('space.defaultReminders')}</label>
        <span className="field__help">{t('project.remindersHint')}</span>
        <ReminderRulesEditor rules={reminders} onChange={setReminders} inheritSummary={t('reminders.noDefault')} />
      </div>
      <div className="field">
        <label className="field__label">{t('project.parentGoal')}</label>
        {isEdit ? (
          <span className="chip chip--space c-indigo">
            <span className="dot" />
            {space?.name ?? ''}
          </span>
        ) : (
          <Select className="select" value={modal.spaceId} disabled>
            {space && <option value={space.id}>{space.name}</option>}
          </Select>
        )}
      </div>
    </Dialog>
  );
}
