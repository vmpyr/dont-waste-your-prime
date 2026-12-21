// Spaces: list with reorder + visibility, archived section, and the
// space editor modal (features/drawer).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ApiError,
  archiveSpace,
  deleteSpace,
  listSpaces,
  patchSpace,
  reorderSpaces,
  restoreSpace,
  type SpaceDTO,
} from '@prime/contracts';
import { api } from '../../../api/client.ts';
import { colorProps } from '../../../lib/color.ts';
import { queryKeys } from '../../../api/queryKeys.ts';
import { useOnline } from '../../../hooks/useOnline.ts';
import { useToasts } from '../../../state/toasts.ts';
import { Button, Icon, IconButton, type IconName } from '../../../ui/index.ts';
import { openSpaceModal } from '../../drawer/index.ts';
import { Section } from '../controls.tsx';
import '../settings.css';

export function SpacesPage() {
  const { t } = useTranslation('settings');
  const online = useOnline();
  const queryClient = useQueryClient();

  const { data: spaces } = useQuery({
    queryKey: queryKeys.spaces(),
    queryFn: () => api(listSpaces, { query: {} }).then((r) => r.data),
  });
  const { data: archived } = useQuery({
    queryKey: ['spaces', 'archived'],
    queryFn: () => api(listSpaces, { query: { archived: 1 } }).then((r) => r.data),
  });

  const active = (spaces ?? []).filter((s) => !s.archivedAt).sort((a, b) => a.sortOrder - b.sortOrder);
  const archivedSpaces = (archived ?? []).filter((s) => s.archivedAt);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.spaces() });
    void queryClient.invalidateQueries({ queryKey: ['spaces', 'archived'] });
  };

  const visibilityMut = useMutation({
    mutationFn: (s: SpaceDTO) =>
      api(patchSpace, { params: { id: s.id }, body: { visible: !s.visible } }).then((r) => r.data),
    onSuccess: invalidate,
  });
  const archiveMut = useMutation({
    mutationFn: (id: string) => api(archiveSpace, { params: { id }, body: {} }).then((r) => r.data),
    onSuccess: invalidate,
  });
  const restoreMut = useMutation({
    mutationFn: (id: string) => api(restoreSpace, { params: { id }, body: {} }).then((r) => r.data),
    onSuccess: invalidate,
  });
  const deleteMut = useMutation({
    mutationFn: (id: string) => api(deleteSpace, { params: { id } }).then((r) => r.data),
    onSuccess: invalidate,
    onError: (err) => {
      useToasts.getState().show({ variant: 'danger', message: err instanceof ApiError ? err.message : t('saveError'), duration: 6000 });
    },
  });
  const reorderMut = useMutation({
    mutationFn: (ids: string[]) => api(reorderSpaces, { body: { ids } }).then((r) => r.data),
    onSuccess: invalidate,
  });

  const move = (index: number, dir: -1 | 1): void => {
    const next = [...active];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(target, 0, item);
    void reorderMut.mutate(next.map((s) => s.id));
  };

  function openSpaceEditor(spaceId?: string): void {
    openSpaceModal(spaceId ?? 'new');
  }

  return (
    <>
      <Section
        title={t('spaces.title')}
        status={
          <Button variant="primary" size="sm" disabled={!online} onClick={() => openSpaceEditor()}>
            {t('spaces.newSpace')}
          </Button>
        }
      />
      <div className="card st-spaces" style={{ marginTop: 6 }}>
        {active.map((s, i) => {
          const swatchColor = colorProps(s.color);
          return (
            <div
              className={['st-space', !s.visible && 'st-space--hidden'].filter(Boolean).join(' ')}
              key={s.id}
            >
              <span className="st-space__handle">
                <Icon name="grip-vertical" />
              </span>
              <span
                className={['swatch', 'swatch--sm', swatchColor.className].filter(Boolean).join(' ')}
                style={swatchColor.style}
              >
                <Icon name={s.icon as IconName} />
              </span>
              <span className="st-space__name">{s.name}</span>
              <span className="chip chip--reason st-space__type">
                {s.kind === 'goal' ? 'Goal' : 'Calendar'}
              </span>
              <span className="st-space__target">
                {s.weeklyTargetMin != null ? `${Math.round(s.weeklyTargetMin / 60)}h/w` : ''}
              </span>
              <span className="st-space__acts" style={{ display: 'flex', gap: 2 }}>
                <IconButton
                  icon={s.visible ? 'eye' : 'eye-off'}
                  size="sm"
                  label={t('spaces.visibility')}
                  onClick={() => visibilityMut.mutate(s)}
                />
                <IconButton icon="chevron-up" size="sm" label={`${s.name} up`} onClick={() => move(i, -1)} />
                <IconButton
                  icon="chevron-down"
                  size="sm"
                  label={`${s.name} down`}
                  onClick={() => move(i, 1)}
                />
                <IconButton
                  icon="edit"
                  size="sm"
                  label={t('edit')}
                  onClick={() => openSpaceEditor(s.id)}
                />
                <IconButton
                  icon="archive"
                  size="sm"
                  label={t('spaces.open')}
                  onClick={() => archiveMut.mutate(s.id)}
                />
              </span>
            </div>
          );
        })}
      </div>

      <Section title={t('spaces.archived')} />
      <div className="card st-spaces" style={{ marginTop: 6 }}>
        {archivedSpaces.length === 0 ? (
          <div className="st-emptyline">
            <Icon name="archive" />
            <span className="st-emptyline__title">{t('spaces.emptyArchived')}</span>
          </div>
        ) : (
          archivedSpaces.map((s) => {
            const swatchColor = colorProps(s.color);
            return (
              <div className="st-space" key={s.id}>
                <span
                  className={['swatch', 'swatch--sm', swatchColor.className].filter(Boolean).join(' ')}
                  style={swatchColor.style}
                >
                  <Icon name={s.icon as IconName} />
                </span>
                <span className="st-space__name">{s.name}</span>
                <span className="st-space__target">{s.archivedAt ? t('spaces.archived') : ''}</span>
                <span className="st-space__acts" style={{ display: 'flex', gap: 2 }}>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!online}
                    onClick={() => restoreMut.mutate(s.id)}
                  >
                    {t('spaces.restore')}
                  </Button>
                  <IconButton
                    icon="trash"
                    size="sm"
                    label={t('spaces.deleteSpace')}
                    onClick={() => deleteMut.mutate(s.id)}
                  />
                </span>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}