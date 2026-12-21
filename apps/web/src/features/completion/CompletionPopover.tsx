// Desktop/tablet completion popover: floats next to the anchor block (or
// centers when opened from the keyboard), flips near edges, Esc handled inside.
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getTask } from '@prime/contracts';
import { useTranslation } from 'react-i18next';
import {
  FloatingPortal,
  arrow,
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { CompletionBody } from './CompletionBody.tsx';
import type { CompletionRequest } from './store.ts';

export interface CompletionPopoverProps {
  request: CompletionRequest;
  initialMode?: 'complete' | 'skip';
  onClose: () => void;
}

export function CompletionPopover({ request, initialMode = 'complete', onClose }: CompletionPopoverProps) {
  const { t } = useTranslation('completion');
  const dirtyRef = useRef(false);
  const arrowRef = useRef<HTMLSpanElement>(null);
  const [discardPromptTick, setDiscardPromptTick] = useState(0);

  const { refs, floatingStyles, context, middlewareData } = useFloating({
    open: true,
    onOpenChange: (open) => !open && onClose(),
    placement: 'right',
    middleware: [offset(8), flip(), shift({ padding: 8 }), arrow({ element: arrowRef })], // eslint-disable-line react-hooks/refs
    whileElementsMounted: autoUpdate,
  });

  useEffect(() => {
    if (request.anchorEl) refs.setReference(request.anchorEl);
  }, [request.anchorEl, refs]);

  const dismiss = useDismiss(context, {
    outsidePress: () => {
      if (dirtyRef.current) {
        setDiscardPromptTick((n) => n + 1);
        return false;
      }
      return true;
    },
    escapeKey: false,
  });
  const { getFloatingProps } = useInteractions([dismiss]);

  const { data: detail, isLoading } = useQuery({
    queryKey: queryKeys.task(request.taskId),
    queryFn: () => api(getTask, { params: { id: request.taskId } }).then((r) => r.data),
  });

  const body = (() => {
    if (isLoading || !detail?.task) {
      return (
        <div className="cp-pop">
          <div className="skeleton" style={{ height: 14, width: '60%' }} />
          <div className="skeleton" style={{ height: 22, width: '80%', marginTop: 10 }} />
          <div className="skeleton" style={{ height: 30, width: '100%', marginTop: 16 }} />
        </div>
      );
    }
    return (
      <CompletionBody
        task={detail.task}
        timeEntries={detail.timeEntries ?? []}
        fromTimer={request.fromTimer}
        initialMode={initialMode}
        onClose={onClose}
        onDirtyChange={(dirty) => {
          dirtyRef.current = dirty;
        }}
        discardPromptTick={discardPromptTick}
      />
    );
  })();

  if (!request.anchorEl) {
    // Keyboard-triggered: centered fixed surface.
    return (
      <FloatingPortal>
        <div
          ref={refs.setFloating}
          className="cp-center"
          role="dialog"
          aria-label={t('ariaLabel')}
          {...getFloatingProps()}
        >
          {body}
        </div>
      </FloatingPortal>
    );
  }

  return (
    <FloatingPortal>
      <div
        role="dialog"
        aria-label={t('ariaLabel')}
        // eslint-disable-next-line react-hooks/refs
        ref={refs.setFloating}
        style={floatingStyles}
        className="popover popover--right cp-surface"
        {...getFloatingProps()}
      >
        <span
          ref={arrowRef}
          className="popover__arrow"
          style={{ left: middlewareData.arrow?.x, top: middlewareData.arrow?.y }}
        />
        {body}
      </div>
    </FloatingPortal>
  );
}
