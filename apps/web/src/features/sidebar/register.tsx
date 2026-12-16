// Side-effect entry: registers the shell `sidebar` slot, the feature CSS, the
// optimistic actions and the keyboard commands. Import once at boot
// (providers.tsx) — the sidebar renders through AppShell's <Slot name="sidebar"/>.
import './sidebar.css';
import './actions.ts';
import './commands.ts';
import { registerSlot } from '../../app/slots.tsx';
import { Sidebar } from './Sidebar.tsx';

export function register(): void {
  registerSlot('sidebar', <Sidebar />);
}

// Mount at import time: a single side-effect import in providers.tsx suffices.
register();
