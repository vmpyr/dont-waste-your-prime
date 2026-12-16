// Notifications boot wiring: bell panel into the `notifications` slot.
import { registerSlot } from '../../app/slots.tsx';
import { NotificationsPanel } from './NotificationsPanel.tsx';

export function register(): void {
  registerSlot('notifications', <NotificationsPanel />);
}
