// Suggest feature barrel: popover + drag hints + plan review.
export { register } from './register.ts';
export { SuggestHost } from './SuggestHost.tsx';
export { PlanReviewHost } from './PlanReview.tsx';
export { openSuggest, useSuggestUi, type SuggestRequest } from './store.ts';
export { ReasonChips } from './ReasonChips.tsx';
export { renderReasonChip, unfitReasonCopy } from './copy.ts';
export { openPlan, clearPlanParam, type PlanScope } from './commands.ts';
export { bandAt, bandClass } from './bands.ts';
export { computeDragBands, type DragComputeInput, type DragComputeResult } from './workerCompute.ts';
