// Global host: mounts the suggest popover from its store, keeps the drag-hint
// bands in sync with the drag session, and shows the drag legend while dragging.
import { useTranslation } from 'react-i18next';
import { useDrag } from '../../state/drag.ts';
import { useDragHints, useDragHintsSync } from './dragHints.ts';
import { SuggestPopover } from './SuggestPopover.tsx';
import { useSuggestUi } from './store.ts';

export function SuggestHost() {
  const request = useSuggestUi((s) => s.request);
  const close = useSuggestUi((s) => s.close);
  useDragHintsSync();

  return (
    <>
      {request && <SuggestPopover request={request} onClose={close} />}
      <DragLegend />
    </>
  );
}

function DragLegend() {
  const { t } = useTranslation('suggest');
  const session = useDrag((s) => s.session);
  const status = useDragHints((s) => s.status);
  if (!session || (status !== 'ready' && status !== 'offline')) return null;
  const kinds = ['good', 'ok', 'poor', 'break', 'blocked'] as const;
  return (
    <div className="sg-legend" aria-hidden="true">
      {kinds.map((k) => (
        <span key={k} className="sg-legend__item">
          <span className={`sg-legend__dot sg-legend__dot--${k}`} />
          {t(`drag.legend.${k}`)}
        </span>
      ))}
    </div>
  );
}
