// Guarded dynamic loads of sibling features that may not exist yet
// (completion, suggest, drawer). import.meta.glob never fails to resolve
// when the target file is absent, so these are safe before those land.
const drawerLoaders = import.meta.glob('../drawer/index.ts');
const completionLoaders = import.meta.glob('../completion/index.ts');
const suggestLoaders = import.meta.glob('../suggest/index.ts');

/** Open the task drawer when the drawer feature is present. */
export async function openTaskDrawerGuarded(id: string): Promise<void> {
  const loader = drawerLoaders['../drawer/index.ts'];
  if (!loader) return;
  const mod = (await loader()) as { openTaskDrawer?: (id: string, tab?: string) => void };
  mod.openTaskDrawer?.(id);
}

/** Open the space modal when the drawer feature is present. */
export async function openSpaceModalGuarded(spaceId: string | 'new'): Promise<void> {
  const loader = drawerLoaders['../drawer/index.ts'];
  if (!loader) return;
  const mod = (await loader()) as { openSpaceModal?: (spaceId: string | 'new') => void };
  mod.openSpaceModal?.(spaceId);
}

/** Open the project modal when the drawer feature is present. */
export async function openProjectModalGuarded(spaceId: string, projectId: string | 'new'): Promise<void> {
  const loader = drawerLoaders['../drawer/index.ts'];
  if (!loader) return;
  const mod = (await loader()) as { openProjectModal?: (spaceId: string, projectId: string | 'new') => void };
  mod.openProjectModal?.(spaceId, projectId);
}

/** Open the completion popover when the completion feature is present. */
export async function openCompletionGuarded(taskId: string, anchorEl?: HTMLElement | null): Promise<void> {
  const loader = completionLoaders['../completion/index.ts'];
  if (!loader) return;
  const mod = (await loader()) as {
    openCompletion?: (taskId: string, anchorEl?: HTMLElement | null) => void;
  };
  mod.openCompletion?.(taskId, anchorEl);
}

/** Open the skip reason picker when the completion feature is present. */
export async function openSkipGuarded(taskId: string, anchorEl?: HTMLElement | null): Promise<void> {
  const loader = completionLoaders['../completion/index.ts'];
  if (!loader) return;
  const mod = (await loader()) as { openSkip?: (taskId: string, anchorEl?: HTMLElement | null) => void };
  mod.openSkip?.(taskId, anchorEl);
}

/** Open the suggest popover when the suggest feature is present. */
export async function openSuggestGuarded(taskId: string, anchorEl?: HTMLElement | null): Promise<void> {
  const loader = suggestLoaders['../suggest/index.ts'];
  if (!loader) return;
  const mod = (await loader()) as { openSuggest?: (taskId: string, anchorEl?: HTMLElement | null) => void };
  mod.openSuggest?.(taskId, anchorEl);
}
