// Settings routes by the `/settings/$section` param.
import type { ComponentType } from 'react';
import { useParams } from '@tanstack/react-router';
import { SETTINGS_SECTIONS, SettingsLayout, type SettingsSection } from './SettingsLayout.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { DisplayPage } from './pages/DisplayPage.tsx';
import { SchedulingPage } from './pages/SchedulingPage.tsx';
import { BreaksPage } from './pages/BreaksPage.tsx';
import { BlocksPage } from './pages/BlocksPage.tsx';
import { RemindersPage } from './pages/RemindersPage.tsx';
import { SpacesPage } from './pages/SpacesPage.tsx';
import { IntegrationsPage } from './pages/IntegrationsPage.tsx';
import { DataPage } from './pages/DataPage.tsx';

export default function SettingsScreen() {
  const { section } = useParams({ strict: false });
  const active = (SETTINGS_SECTIONS.includes(section as SettingsSection) ? section : 'profile') as SettingsSection;

  const pages: Record<SettingsSection, ComponentType> = {
    profile: ProfilePage,
    display: DisplayPage,
    scheduling: SchedulingPage,
    breaks: BreaksPage,
    blocks: BlocksPage,
    reminders: RemindersPage,
    spaces: SpacesPage,
    integrations: IntegrationsPage,
    data: DataPage,
  };
  const Page = pages[active] ?? ProfilePage;

  return (
    <SettingsLayout section={active} page={<Page />} />
  );
}