// Mounts the open completion/skip surface: popover on desktop/tablet, sheet on
// mobile. Rendered once by the shell (inside QueryClientProvider).
import { useBreakpoint } from '../../hooks/useBreakpoint.ts';
import { useCompletionUi } from './store.ts';
import { CompletionPopover } from './CompletionPopover.tsx';
import { CompletionSheet } from './CompletionSheet.tsx';

export function CompletionHost() {
  const completion = useCompletionUi((s) => s.completion);
  const skip = useCompletionUi((s) => s.skip);
  const close = useCompletionUi((s) => s.close);
  const breakpoint = useBreakpoint();

  const request = completion ?? skip;
  if (!request) return null;

  const initialMode = skip ? 'skip': 'complete';

  if (breakpoint === 'mobile') {
    return <CompletionSheet request={request} initialMode={initialMode} onClose={close} />;
  }
  return <CompletionPopover request={request} initialMode={initialMode} onClose={close} />;
}
