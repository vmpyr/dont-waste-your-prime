// Side-effect entry: feature CSS, commands (P/S), the overlay-layer renderer
// and the drag-label annotator. Self-registers on import (boot in providers.tsx);
// `register()` is exported for explicit programmatic wiring and is idempotent.
import './suggest.css';
import { registerCommands } from './commands.ts';
import { registerHintsAnnotator } from './dragHints.ts';
import { registerOverlay } from './overlay.tsx';

let registered = false;

export function register(): void {
  if (registered) return;
  registered = true;
  registerCommands();
  registerHintsAnnotator();
  registerOverlay();
}

register();
