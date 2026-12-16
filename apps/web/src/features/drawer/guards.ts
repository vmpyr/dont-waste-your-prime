// Guarded dynamic loads of sibling features that may not exist yet
// (completion, suggest) live in sibling features. import.meta.glob never fails to resolve
// when the target file is absent, so these are safe before those land.
const completionLoaders = import.meta.glob('../completion/index.ts');
const suggestLoaders = import.meta.glob('../suggest/index.ts');

/** Open the completion popover for a task when the completion feature is present. */
export async function openCompletionGuarded(taskId: string): Promise<void> {
  const loader = completionLoaders['../completion/index.ts'];
  if (!loader) return;
  const mod = (await loader()) as { openCompletion?: (taskId: string) => void };
  mod.openCompletion?.(taskId);
}

/** Open the suggest popover for a task when the suggest feature is present. */
export async function openSuggestGuarded(taskId: string): Promise<void> {
  const loader = suggestLoaders['../suggest/index.ts'];
  if (!loader) return;
  const mod = (await loader()) as { openSuggest?: (taskId: string) => void };
  mod.openSuggest?.(taskId);
}
