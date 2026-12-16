// Drawer feature barrel. Exports the host, the shared scope dialog,
// and the entry functions other features call.
export { DrawerHost } from './DrawerHost.tsx';
export { ScopeDialog } from './ScopeDialog.tsx';
export {
  openTaskDrawer,
  openEventDrawer,
  openRoutineDrawer,
  openSpaceModal,
  openProjectModal,
  openScopeDialog,
} from './entries.ts';
export type { ParsedItem } from './hooks.ts';
