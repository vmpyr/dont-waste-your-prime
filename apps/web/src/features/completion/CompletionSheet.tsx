// Mobile completion sheet: same body as the popover, with the
// footer pinned via sticky positioning (see completion.css).
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getTask } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { Sheet } from '../../ui/index.ts';
import { CompletionBody } from './CompletionBody.tsx';
import type { CompletionRequest } from './store.ts';

export interface CompletionSheetProps {
  request: CompletionRequest;
  initialMode?: 'complete' | 'skip';
  onClose: () => void;
}

export function CompletionSheet({ request, initialMode = 'complete', onClose }: CompletionSheetProps) {
  const dirtyRef = useRef(false);
  const [discardPromptTick, setDiscardPromptTick] = useState(0);

  const requestClose = () => {
    if (dirtyRef.current) {
      setDiscardPromptTick((n) => n + 1);
      return;
    }
    onClose();
  };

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

  return (
    <Sheet open onClose={requestClose} hideHeader detent={92}>
      <div className="cp-sheet-body" data-testid="completion-sheet">
        {body}
      </div>
    </Sheet>
  );
}
