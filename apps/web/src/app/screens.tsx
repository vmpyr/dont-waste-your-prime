// Route → lazy feature-screen registry. Feature modules
// own the component files; this map stays the single routing source.
import { lazy, type ComponentType } from 'react';

export const screens: Record<string, ComponentType> = {
  calendar: lazy(() => import('../features/calendar/CalendarScreen.tsx')),
  reports: lazy(() => import('../features/reports/ReportsScreen.tsx')),
  report: lazy(() => import('../features/reports/ReportScreen.tsx')),
  settings: lazy(() => import('../features/settings/SettingsScreen.tsx')),
  admin: lazy(() => import('../features/admin/AdminScreen.tsx')),
  setup: lazy(() => import('../features/auth/SetupScreen.tsx')),
  login: lazy(() => import('../features/auth/LoginScreen.tsx')),
  register: lazy(() => import('../features/auth/RegisterScreen.tsx')),
  invite: lazy(() => import('../features/auth/InviteScreen.tsx')),
  reset: lazy(() => import('../features/auth/ResetScreen.tsx')),
  onboarding: lazy(() => import('../features/onboarding/OnboardingScreen.tsx')),
  backlog: lazy(() => import('../features/mobile/BacklogScreen.tsx')),
  upcoming: lazy(() => import('../features/mobile/UpcomingScreen.tsx')),
  more: lazy(() => import('../features/mobile/MoreScreen.tsx')),
};