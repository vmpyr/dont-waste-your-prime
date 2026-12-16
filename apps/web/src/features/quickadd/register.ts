// Quick-add boot wiring: create actions + (no extra commands — `n` is already
// registered by app/commands.ts). Kept as a side-effect module for symmetry.
import './actions.ts';

export function register(): void {
  /* commands come from app/commands.ts; actions registered on import above */
}
