// Side-effect entry: registers the shell `drawer` slot, the fixture CSS and
// all drawer mutation actions. Import once at boot (providers.tsx).
import './drawer.css';
import './actions.ts';
import { registerSlot } from '../../app/slots.tsx';
import { DrawerHost } from './DrawerHost.tsx';

registerSlot('drawer', <DrawerHost />);
