// Learned breaks: list with confirm/rename/delete + reset/recompute.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ApiError,
  confirmBlock,
  deleteBlock,
  listBlocks,
  patchBlock,
  recomputeLearnedBlocks,
  resetLearnedBlocks,
  type BlockDTO,
} from '@prime/contracts';
import { api } from '../../../api/client.ts';
import { queryKeys } from '../../../api/queryKeys.ts';
import { useOnline } from '../../../hooks/useOnline.ts';
import { useToasts } from '../../../state/toasts.ts';
import { Button, Dialog, Icon, IconButton } from '../../../ui/index.ts';
import { Row, SaveStatus, Section } from '../controls.tsx';
import '../settings.css';

const DAY_SHORT = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

export function BreaksPage() {
  const { t } = useTranslation('settings');
  const online = useOnline();
  const queryClient = useQueryClient();
  const [renaming, setRenaming] = useState<BlockDTO | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const { data: blocks, isLoading } = useQuery({
    queryKey: queryKeys.blocks(),
    queryFn: () => api(listBlocks, {}).then((r) => r.data),
  });
  const learned = (blocks ?? []).filter((b) => b.kind === 'learned');

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: queryKeys.blocks() });

  const confirmMut = useMutation({
    mutationFn: (id: string) => api(confirmBlock, { params: { id }, body: {} }).then((r) => r.data),
    onSuccess: invalidate,
  });
  const renameMut = useMutation({
    mutationFn: (v: { id: string; name: string }) => api(patchBlock, { params: { id: v.id }, body: { name: v.name } }).then((r) => r.data),
    onSuccess: invalidate,
  });
  const deleteMut = useMutation({
    mutationFn: (id: string) => api(deleteBlock, { params: { id } }).then((r) => r.data),
    onSuccess: invalidate,
  });
  const resetMut = useMutation({
    mutationFn: () => api(resetLearnedBlocks, { body: {} }).then((r) => r.data),
    onSuccess: () => {
      invalidate();
      setConfirmingReset(false);
    },
  });
  const recomputeMut = useMutation({
    mutationFn: () => api(recomputeLearnedBlocks, { body: {} }).then((r) => r.data),
    onSuccess: invalidate,
    onError: (err) => {
      useToasts.getState().show({ variant: 'danger', message: err instanceof ApiError ? err.message : t('saveError'), duration: 6000 });
    },
  });

  return (
    <>
      <Section
        title={t('breaks.title')}
        status={
          <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            <SaveStatus saving={false} online={online} />
            <Button variant="ghost" size="sm" disabled={!online} onClick={() => recomputeMut.mutate()}>
              {t('breaks.recompute')}
            </Button>
          </span>
        }
      />
      <Row label={t('breaks.desc')} stack>
        <div className="card" style={{ width: '100%' }}>
          {isLoading ? (
            <div className="st-learn">
              {[0, 1, 2].map((i) => (
                <div className="st-learn__row" key={i}>
                  <span className="skeleton" style={{ width: 76, height: 14 }} />
                  <span className="skeleton" style={{ width: 116, height: 12 }} />
                </div>
              ))}
            </div>
          ) : learned.length === 0 ? (
            <div className="st-emptyline">
              <Icon name="coffee" />
              <span className="st-emptyline__title">{t('breaks.emptyTitle')}</span>
              <span className="st-emptyline__hint">{t('breaks.emptyHint')}</span>
            </div>
          ) : (
            <div className="st-learn">
              {learned.map((b) => (
                <div className="st-learn__row" key={b.id}>
                  {renaming?.id === b.id ? (
                    <input
                      className="input st-learn__rename"
                      defaultValue={b.name}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          renameMut.mutate({ id: b.id, name: (e.target as HTMLInputElement).value });
                          setRenaming(null);
                        }
                        if (e.key === 'Escape') setRenaming(null);
                      }}
                      onBlur={(e) => {
                        if (e.target.value !== b.name) renameMut.mutate({ id: b.id, name: e.target.value });
                        setRenaming(null);
                      }}
                    />
                  ) : (
                    <span className="st-learn__name" title={b.name}>
                      {b.name}
                    </span>
                  )}
                  <span className="st-learn__meta">
                    {b.weekdays.map((d) => DAY_SHORT[d - 1]).join(', ')} · {b.start}–{b.end}
                  </span>
                  <span className="st-learn__conf">
                    <span className="st-confbar">
                      <span className="st-confbar__fill" style={{ width: `${Math.round((b.confidence ?? 0) * 100)}%` }} />
                    </span>
                    {b.confidence != null ? `${Math.round(b.confidence * 100)}%` : ''}
                  </span>
                  <span className="chip chip--reason st-learn__src">
                    {b.source === 'history' ? t('breaks.sourceHistory') : t('breaks.sourceRejection')}
                  </span>
                  <span className="st-learn__acts">
                    <Button variant="ghost" size="sm" disabled={!online} onClick={() => confirmMut.mutate(b.id)}>
                      {t('breaks.confirm')}
                    </Button>
                    <IconButton icon="edit" size="sm" label={t('breaks.rename')} onClick={() => setRenaming(b)} />
                    <IconButton icon="trash" size="sm" label={t('breaks.delete')} onClick={() => deleteMut.mutate(b.id)} />
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Row>

      <Row label={t('breaks.reset')} desc={t('breaks.resetDesc')}>
        <Button variant="danger-ghost" disabled={!online} onClick={() => setConfirmingReset(true)}>
          {t('breaks.reset')}
        </Button>
      </Row>

      <Dialog
        open={confirmingReset}
        onOpenChange={setConfirmingReset}
        title={t('breaks.resetConfirm')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmingReset(false)}>
              {t('cancel')}
            </Button>
            <Button variant="danger" loading={resetMut.isPending} onClick={() => resetMut.mutate()}>
              {t('breaks.reset')}
            </Button>
          </>
        }
      >
        {t('breaks.resetConfirmHint')}
      </Dialog>
    </>
  );
}
