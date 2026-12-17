// Explicit blocks: list + new/edit block form (name, weekdays, time range)
// and confirmed delete.
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, createBlock, deleteBlock, listBlocks, newId, patchBlock, type BlockDTO, type Weekday } from '@prime/contracts';
import { api } from '../../../api/client.ts';
import { queryKeys } from '../../../api/queryKeys.ts';
import { useOnline } from '../../../hooks/useOnline.ts';
import { Button, Dialog, Icon, IconButton, Input } from '../../../ui/index.ts';
import { Row, SaveStatus, Section } from '../controls.tsx';
import '../settings.css';

const DAYS: { value: Weekday; short: string }[] = [
  { value: 1, short: 'M' },
  { value: 2, short: 'T' },
  { value: 3, short: 'W' },
  { value: 4, short: 'T' },
  { value: 5, short: 'F' },
  { value: 6, short: 'S' },
  { value: 7, short: 'S' },
];

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

interface BlockForm {
  name: string;
  weekdays: Weekday[];
  start: string;
  end: string;
}

const EMPTY_FORM: BlockForm = { name: '', weekdays: [], start: '09:00', end: '10:00' };

function formOf(b: BlockDTO): BlockForm {
  return { name: b.name, weekdays: [...b.weekdays], start: b.start, end: b.end };
}

export function BlocksPage() {
  const { t } = useTranslation('settings');
  const online = useOnline();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<BlockDTO | null>(null);
  const [form, setForm] = useState<BlockForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BlockDTO | null>(null);

  const { data: blocks, isLoading } = useQuery({
    queryKey: queryKeys.blocks(),
    queryFn: () => api(listBlocks, {}).then((r) => r.data),
  });
  const explicit = (blocks ?? []).filter((b) => b.kind === 'explicit');

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: queryKeys.blocks() });

  const upsertMut = useMutation({
    mutationFn: (body: { id: string; name: string; weekdays: Weekday[]; start: string; end: string }) =>
      editing != null
        ? api(patchBlock, { params: { id: editing.id }, body }).then((r) => r.data)
        : api(createBlock, { body: { ...body, kind: 'explicit' as const } }).then((r) => r.data),
    onSuccess: () => {
      invalidate();
      setShowForm(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      setError(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : t('saveError')),
  });
  const deleteMut = useMutation({
    mutationFn: (id: string) => api(deleteBlock, { params: { id } }).then((r) => r.data),
    onSuccess: () => {
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : t('saveError')),
  });
  const toggleMut = useMutation({
    mutationFn: (b: BlockDTO) => api(patchBlock, { params: { id: b.id }, body: { suppressed: !b.suppressed } }).then((r) => r.data),
    onSuccess: invalidate,
  });

  function startNew(): void {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError(null);
    setShowForm(true);
  }

  function startEdit(b: BlockDTO): void {
    setEditing(b);
    setForm(formOf(b));
    setError(null);
    setShowForm(true);
  }

  function submit(e: FormEvent): void {
    e.preventDefault();
    if (form.name.trim() === '') return;
    if (form.weekdays.length === 0) return;
    if (!TIME_RE.test(form.start) || !TIME_RE.test(form.end)) return;
    upsertMut.mutate({ id: editing?.id ?? newId(), name: form.name.trim(), weekdays: form.weekdays, start: form.start, end: form.end });
  }

  const toggleDay = (d: Weekday): void => {
    setForm((f) => ({ ...f, weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d] }));
  };

  return (
    <>
      <Section
        title={t('blocks.title')}
        status={
          <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            <SaveStatus saving={false} online={online} />
            <Button variant="primary" size="sm" disabled={!online} onClick={startNew}>
              {t('blocks.new')}
            </Button>
          </span>
        }
      />
      <Row label={t('blocks.desc')} stack>
        <div className="card" style={{ width: '100%' }}>
          {isLoading ? (
            <div className="st-blocks">
              {[0, 1].map((i) => (
                <div className="st-block" key={i}>
                  <span className="skeleton" style={{ width: 120, height: 14 }} />
                </div>
              ))}
            </div>
          ) : explicit.length === 0 && !showForm ? (
            <div className="st-emptyline">
              <Icon name="coffee" />
              <span className="st-emptyline__title">{t('blocks.emptyTitle')}</span>
              <span className="st-emptyline__hint">{t('blocks.emptyHint')}</span>
            </div>
          ) : (
            <div className="st-blocks">
              {explicit.map((b) => (
                <div className="st-block" key={b.id}>
                  <button type="button" className="st-block__edit" onClick={() => startEdit(b)} aria-label={t('blocks.edit')}>
                    <Icon name="coffee" className="st-block__icon" />
                    <span className="st-block__name">{b.name}</span>
                    <span className="st-block__meta">
                      {b.weekdays.map((d) => DAYS[d - 1]?.short).join(' ')} · {b.start}–{b.end}
                      {b.suppressed ? ` · ${t('reminders.disabled')}` : ''}
                    </span>
                  </button>
                  <IconButton
                    icon={b.suppressed ? 'eye-off' : 'eye'}
                    size="sm"
                    label={t('spaces.visibility')}
                    onClick={() => toggleMut.mutate(b)}
                  />
                  <IconButton icon="trash" size="sm" label={t('blocks.delete')} onClick={() => setDeleteTarget(b)} />
                </div>
              ))}
              {showForm && (
                <form className="st-newblock" onSubmit={submit} style={{ marginTop: 8 }}>
                  <div className="st-newblock__head">
                    <Icon name="plus" />
                    {editing ? t('blocks.edit') : t('blocks.new')}
                  </div>
                  <div className="st-newblock__body">
                    <div className="field field--wide">
                      <label className="field__label" htmlFor="nb-name">
                        {t('blocks.name')}
                      </label>
                      <Input id="nb-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                    </div>
                    <div className="field field--wide">
                      <label className="field__label">{t('blocks.weekdays')}</label>
                      <div className="st-wdrow">
                        {DAYS.map((d) => (
                          <button
                            key={d.value}
                            type="button"
                            className={['st-wd', form.weekdays.includes(d.value) && 'is-on'].filter(Boolean).join(' ')}
                            onClick={() => toggleDay(d.value)}
                          >
                            {d.short}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="field">
                      <label className="field__label">{t('blocks.start')}</label>
                      <Input type="text" className="input--time" value={form.start} onChange={(e) => setForm((f) => ({ ...f, start: e.target.value }))} />
                    </div>
                    <div className="field">
                      <label className="field__label">{t('blocks.end')}</label>
                      <Input type="text" className="input--time" value={form.end} onChange={(e) => setForm((f) => ({ ...f, end: e.target.value }))} />
                    </div>
                  </div>
                  {error && (
                    <div className="banner banner--error" style={{ margin: '0 14px' }}>
                      <div className="banner__body">{error}</div>
                    </div>
                  )}
                  <div className="st-newblock__foot">
                    <Button
                      variant="ghost"
                      type="button"
                      onClick={() => {
                        setShowForm(false);
                        setEditing(null);
                        setError(null);
                      }}
                    >
                      {t('cancel')}
                    </Button>
                    <Button variant="primary" type="submit" loading={upsertMut.isPending} disabled={!online}>
                      {editing ? t('save') : t('blocks.create')}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </Row>

      <Dialog
        open={deleteTarget != null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t('blocks.deleteConfirmTitle', { name: deleteTarget?.name ?? '' })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              {t('cancel')}
            </Button>
            <Button variant="danger" loading={deleteMut.isPending} onClick={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}>
              {t('blocks.delete')}
            </Button>
          </>
        }
      >
        <p className="st-row__desc">{t('blocks.deleteConfirmBody')}</p>
      </Dialog>
    </>
  );
}