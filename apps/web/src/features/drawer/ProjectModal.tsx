// Project modal: name, color, weekly target, reminders; parent goal
// is fixed by the URL space (the contract has no project-move endpoint).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newId, type PaletteColor, type ReminderRule, type SpaceDTO } from '@prime/contracts';
import { useAction } from '../../api/actions.ts';
import { useSpaces } from '../../hooks/useQueries.ts';
import { Button, ColorPicker, Dialog, Input, Select, Switch } from '../../ui/index.ts';
import { colorProps } from '../../lib/color.ts';
import { createProjectAction, patchProjectAction } from './actions.ts';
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
  const [hasTarget, setHasTarget] = useState(false);
  const [reminders, setReminders] = useState<ReminderRule[]>([]);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!modal) return;
    if (existing) {
      setName(existing.name);
      setColor(existing.color);
      setHasTarget(existing.weeklyTargetMin != null);
      setTargetHours(existing.weeklyTargetMin != null ? Math.round(existing.weeklyTargetMin / 60) : 5);
      setReminders(existing.defaultReminders);
    } else {
      setName('');
      setColor('blue');
      setHasTarget(false);
      setTargetHours(5);
      setReminders([]);
    }
  }, [modal, existing]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!modal) return null;

  const isEdit = !!existing;
  const parentColor = colorProps(space?.color);

  const save = (): void => {
    const body = {
      name: name.trim(),
      color,
      weeklyTargetMin: hasTarget ? targetHours * 60 : null,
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
        <ColorPicker value={color} onChange={setColor} label={t('space.color')} />
        <span className="field__help">{t('project.colorHint')}</span>
      </div>
      <div className="field">
        <div className="dr-target-header">
          <label className="field__label">{t('space.weeklyTarget')}</label>
          <span className="dr-inline">
            <span className="fs-12 text-3">{hasTarget ? t('space.weeklyTargetOn') : t('space.noTarget')}</span>
            <Switch checked={hasTarget} onChange={setHasTarget} label={t('space.weeklyTarget')} />
          </span>
        </div>
        <div className={['dr-target', !hasTarget && 'is-disabled'].filter(Boolean).join(' ')} aria-disabled={!hasTarget}>
          <Stepper value={targetHours} onChange={setTargetHours} label="hours" disabled={!hasTarget} />
          <span className="text-2">{t('space.hoursPerWeek')}</span>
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
          <span
            className={['chip', 'chip--space', parentColor.className].filter(Boolean).join(' ')}
            style={parentColor.style}
          >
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
