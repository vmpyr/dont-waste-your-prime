// Recurrence scope dialog: This / This and following / All.
// Consumed by the drawers for occurrence edits and by the calendar
// for drag-move scopes — open via `openScopeDialog` from features/drawer.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Scope } from '@prime/contracts';
import { Button, Dialog } from '../../ui/index.ts';
import { useDrawerFeature } from './state.ts';

export interface ScopeOption {
  value: Scope;
  label: string;
  sub: string;
}

export function ScopeDialog() {
  const { t } = useTranslation('drawer');
  const request = useDrawerFeature((s) => s.scope);
  const closeScope = useDrawerFeature((s) => s.closeScope);
  const [selected, setSelected] = useState<Scope>('this');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (request) setSelected(request.defaultScope ?? 'this');
  }, [request]);

  if (!request) return null;

  const deleteVariant = request.variant === 'delete';
  const options: ScopeOption[] = [
    {
      value: 'this',
      label: t('scope.this'),
      sub: deleteVariant ? t('scope.thisDeleteSub') : t('scope.thisSub'),
    },
    {
      value: 'following',
      label: t('scope.following'),
      sub: request.followingDate
        ? t('scope.followingSub', { date: request.followingDate })
        : t('scope.followingSubNone'),
    },
    {
      value: 'all',
      label: t('scope.all'),
      sub: deleteVariant
        ? request.subAllDelete ?? t('scope.allDeleteSub')
        : request.subAll ?? t('scope.allSubTask'),
    },
  ];

  return (
    <Dialog
      open={!!request}
      onOpenChange={(open) => {
        if (!open) closeScope();
      }}
      title={request.title}
      width={400}
      footer={
        <>
          <Button variant="secondary" onClick={closeScope}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={deleteVariant ? 'danger' : 'primary'}
            onClick={() => {
              const scope = selected;
              closeScope();
              request.onApply(scope);
            }}
          >
            {deleteVariant ? t('common.delete') : t('common.apply')}
          </Button>
        </>
      }
    >
      <p className="fs-13 text-2" style={{ marginBottom: 10 }}>
        {request.itemLabel}
      </p>
      <div className="dr-scope">
        {options.map((opt) => (
          <label
            key={opt.value}
            aria-label={opt.label}
            className={['dr-scope__opt', opt.value === selected && 'is-active'].filter(Boolean).join(' ')}
          >
            <span className="radio">
              <input
                type="radio"
                name="scope"
                checked={selected === opt.value}
                onChange={() => setSelected(opt.value)}
              />
              <span className="radio__box" />
            </span>
            <span>
              <span className="dr-scope__label">{opt.label}</span>
              <span className="dr-scope__sub">{opt.sub}</span>
            </span>
          </label>
        ))}
      </div>
    </Dialog>
  );
}

/** Open the scope dialog from anywhere (exported for the calendar). */
export function openScopeDialog(request: {
  title: string;
  itemLabel: string;
  variant: 'edit' | 'delete';
  defaultScope?: Scope;
  followingDate?: string;
  onApply: (scope: Scope) => void;
}): void {
  useDrawerFeature.getState().openScope({
    title: request.title,
    itemLabel: request.itemLabel,
    variant: request.variant,
    defaultScope: request.defaultScope ?? 'this',
    followingDate: request.followingDate,
    onApply: request.onApply,
  });
}
