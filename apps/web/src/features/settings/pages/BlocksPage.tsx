// Explicit blocks: list + new-block form (name, weekdays, time range).
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, createBlock, deleteBlock, listBlocks, newId, patchBlock, type BlockDTO, type Weekday } from '@prime/contracts';
import { api } from '../../../api/client.ts';
import { queryKeys } from '../../../api/queryKeys.ts';
import { useOnline } from '../../../hooks/useOnline.ts';
import { Button, Icon, IconButton, Input } from '../../../ui/index.ts';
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

export function BlocksPage() {
  const { t } = useTranslation('settings');
  const online = useOnline();
  const queryClient = useQueryClient();
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState('');
  const [weekdays, setWeekdays] = useState<Weekday[]>([]);
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('10:00');
  const [error, setError] = useState<string | null>(null);

  const { data: blocks, isLoading } = useQuery({
    queryKey: queryKeys.blocks(),
    queryFn: () => api(listBlocks, {}).then((r) => r.data),
  });
  const explicit = (blocks ?? []).filter((b) => b.kind === 'explicit');

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: queryKeys.blocks() });

  const createMut = useMutation({
    mutationFn: (body: { id: string; name: string; weekdays: Weekday[]; start: string; end: string }) =>
      api(createBlock, { body: { ...body, kind: 'explicit' as const } }).then((r) => r.data),
    onSuccess: () => {
      invalidate();
      setShowNew(false);
      setName('');
      setWeekdays([]);
      setError(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : t('saveError')),
  });
  const deleteMut = useMutation({
    mutationFn: (id: string) => api(deleteBlock, { params: { id } }).then((r) => r.data),
    onSuccess: invalidate,
  });
  const toggleMut = useMutation({
    mutationFn: (b: BlockDTO) => api(patchBlock, { params: { id: b.id }, body: { suppressed: !b.suppressed } }).then((r) => r.data),
    onSuccess: invalidate,
  });

  function submit(e: FormEvent): void {
    e.preventDefault();
    if (name.trim() === '') return;
    if (weekdays.length === 0) return;
    if (!TIME_RE.test(start) || !TIME_RE.test(end)) return;
    createMut.mutate({ id: newId(), name: name.trim(), weekdays, start, end });
  }

  const toggleDay = (d: Weekday): void => {
    setWeekdays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  return (
    <>
      <Section
        title={t('blocks.title')}
        status={
          <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            <SaveStatus saving={false} online={online} />
            <Button variant="primary" size="sm" disabled={!online} onClick={() => setShowNew((v) => !v)}>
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
          ) : explicit.length === 0 && !showNew ? (
            <div className="st-emptyline">
              <Icon name="coffee" />
              <span className="st-emptyline__title">{t('blocks.emptyTitle')}</span>
              <span className="st-emptyline__hint">{t('blocks.emptyHint')}</span>
            </div>
          ) : (
            <div className="st-blocks">
              {explicit.map((b) => (
                <div className="st-block" key={b.id}>
                  <Icon name="coffee" className="st-block__icon" />
                  <span className="st-block__name">{b.name}</span>
                  <span className="st-block__meta">
                    {b.weekdays.map((d) => DAYS[d - 1]?.short).join(' ')} · {b.start}–{b.end}
                    {b.suppressed ? ` · ${t('reminders.disabled')}` : ''}
                  </span>
                  <IconButton
                    icon={b.suppressed ? 'eye-off' : 'eye'}
                    size="sm"
                    label={t('spaces.visibility')}
                    onClick={() => toggleMut.mutate(b)}
                  />
                  <IconButton icon="trash" size="sm" label={t('blocks.delete')} onClick={() => deleteMut.mutate(b.id)} />
                </div>
              ))}
              {showNew && (
                <form className="st-newblock" onSubmit={submit} style={{ marginTop: 8 }}>
                  <div className="st-newblock__head">
                    <Icon name="plus" />
                    {t('blocks.new')}
                  </div>
                  <div className="st-newblock__body">
                    <div className="field field--wide">
                      <label className="field__label" htmlFor="nb-name">
                        {t('blocks.name')}
                      </label>
                      <Input id="nb-name" value={name} onChange={(e) => setName(e.target.value)} />
                    </div>
                    <div className="field field--wide">
                      <label className="field__label">{t('blocks.weekdays')}</label>
                      <div className="st-wdrow">
                        {DAYS.map((d) => (
                          <button
                            key={d.value}
                            type="button"
                            className={['st-wd', weekdays.includes(d.value) && 'is-on'].filter(Boolean).join(' ')}
                            onClick={() => toggleDay(d.value)}
                          >
                            {d.short}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="field">
                      <label className="field__label">{t('blocks.start')}</label>
                      <Input type="text" className="input--time" value={start} onChange={(e) => setStart(e.target.value)} />
                    </div>
                    <div className="field">
                      <label className="field__label">{t('blocks.end')}</label>
                      <Input type="text" className="input--time" value={end} onChange={(e) => setEnd(e.target.value)} />
                    </div>
                  </div>
                  {error && (
                    <div className="banner banner--error" style={{ margin: '0 14px' }}>
                      <div className="banner__body">{error}</div>
                    </div>
                  )}
                  <div className="st-newblock__foot">
                    <Button variant="ghost" type="button" onClick={() => setShowNew(false)}>
                      {t('cancel')}
                    </Button>
                    <Button variant="primary" type="submit" loading={createMut.isPending} disabled={!online}>
                      {t('blocks.create')}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </Row>
    </>
  );
}
