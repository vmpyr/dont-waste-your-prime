// Completion feature: form defaults via core, popover/sheet, skip flow,
// deep-link watcher, keyboard commands. See register() for boot wiring.
import './completion.css';

export { openCompletion, openSkip, useCompletionUi } from './store.ts';
export { CompletionHost } from './CompletionHost.tsx';
export { CompletionDeepLinkWatcher } from './CompletionDeepLinkWatcher.tsx';
export { CompletionPopover } from './CompletionPopover.tsx';
export { CompletionSheet } from './CompletionSheet.tsx';
export { CompletionBody } from './CompletionBody.tsx';
export { useCompletionForm, computeCompletionDefaults } from './useCompletionForm.ts';
export { instantDone, register } from './register.ts';
export { reopenTaskWithUndo } from './reopen.ts';
