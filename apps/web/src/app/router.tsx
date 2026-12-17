import { createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router';
import type { InstanceDTO, LocalDate, MeResponse, ViewKind } from '@prime/contracts';
import { queryClient } from './queryClient.ts';
import { fetchInstance, fetchMe } from '../hooks/useQueries.ts';
import { AppShell } from './AppShell.tsx';
import { MobileShell } from './MobileShell.tsx';
import { screens } from './screens.tsx';
import { useBreakpoint } from '../hooks/useBreakpoint.ts';

const VIEWS: ViewKind[] = ['day', 'week', 'month', 'agenda'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface CalendarSearch {
  view?: ViewKind;
  date?: LocalDate;
  item?: string;
  complete?: '1' | '0';
  plan?: 'day' | 'week';
}

function parseCalendarSearch(search: Record<string, unknown>): CalendarSearch {
  const out: CalendarSearch = {};
  if (VIEWS.includes(search.view as ViewKind)) out.view = search.view as ViewKind;
  if (typeof search.date === 'string' && DATE_RE.test(search.date)) out.date = search.date as LocalDate;
  if (typeof search.item === 'string' && search.item) out.item = search.item;
  if (search.complete === '1' || search.complete === '0') out.complete = search.complete;
  if (search.plan === 'day' || search.plan === 'week') out.plan = search.plan;
  return out;
}

const PUBLIC_AUTH_PATHS = ['/login', '/register', '/onboarding'];
function isPublicAuthPath(pathname: string): boolean {
  return PUBLIC_AUTH_PATHS.some((p) => pathname.startsWith(p)) || /^\/(invite|reset)\//.test(pathname);
}
function isSetupPath(pathname: string): boolean {
  return pathname.startsWith('/setup');
}

const rootRoute = createRootRoute({
  beforeLoad: async ({ location, cause }) => {
    const pathname = location.pathname;
    if (cause === 'preload') return;

    // Setup-first: everything redirects to /setup until the instance is created.
    if (!isSetupPath(pathname)) {
      const instance = await queryClient.ensureQueryData<InstanceDTO>({
        queryKey: ['instance'],
        queryFn: fetchInstance,
        staleTime: 5 * 60_000,
      });
      if (!instance.setupDone) {
        throw redirect({ to: '/setup' });
      }
      if (isSetupPath(pathname)) return;
    }

    // Auth + onboarding.
    const meData = await queryClient.ensureQueryData<MeResponse | null>({
      queryKey: ['me'],
      queryFn: fetchMe,
      staleTime: 30_000,
    });

    if (!meData) {
      if (!isPublicAuthPath(pathname) && !isSetupPath(pathname)) {
        throw redirect({ to: '/login' });
      }
      return;
    }

    if (meData && isSetupPath(pathname)) {
      throw redirect({ to: '/calendar' });
    }
    if (meData && isPublicAuthPath(pathname) && !pathname.startsWith('/onboarding')) {
      throw redirect({ to: '/calendar' });
    }
    if (!meData.settings.onboardingDone && pathname !== '/onboarding') {
      throw redirect({ to: '/onboarding' });
    }
    if (meData.settings.onboardingDone && pathname === '/onboarding') {
      throw redirect({ to: '/calendar' });
    }
  },
});

const authRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'auth',
});

const setupRoute = createRoute({ getParentRoute: () => authRoute, path: '/setup', component: () => <Screens route="setup" /> });
const loginRoute = createRoute({ getParentRoute: () => authRoute, path: '/login', component: () => <Screens route="login" /> });
const registerRoute = createRoute({ getParentRoute: () => authRoute, path: '/register', component: () => <Screens route="register" /> });
const inviteRoute = createRoute({ getParentRoute: () => authRoute, path: '/invite/$token', component: () => <Screens route="invite" /> });
const resetRoute = createRoute({ getParentRoute: () => authRoute, path: '/reset/$token', component: () => <Screens route="reset" /> });
const onboardingRoute = createRoute({ getParentRoute: () => authRoute, path: '/onboarding', component: () => <Screens route="onboarding" /> });

/** Breakpoint-aware primary shell (AppShell desktop/tablet, MobileShell mobile). */
function PrimaryShell() {
  const breakpoint = useBreakpoint();
  return breakpoint === 'mobile' ? <MobileShell /> : <AppShell />;
}

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  component: PrimaryShell,
});

const calendarRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/calendar',
  validateSearch: parseCalendarSearch,
  component: () => <Screens route="calendar" />,
});

const reportsRoute = createRoute({ getParentRoute: () => appRoute, path: '/reports', component: () => <Screens route="reports" /> });
const reportRoute = createRoute({ getParentRoute: () => appRoute, path: '/reports/$weekStart', component: () => <Screens route="report" /> });
const settingsRoute = createRoute({ getParentRoute: () => appRoute, path: '/settings/$section', component: () => <Screens route="settings" /> });

const adminRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin',
  beforeLoad: async () => {
    const meData = queryClient.getQueryData<MeResponse | null>(['me']);
    if (meData && meData.user.role !== 'admin') throw redirect({ to: '/calendar' });
    throw redirect({ to: '/admin/users' });
  },
});

const adminUsersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/users',
  beforeLoad: async () => {
    const meData = queryClient.getQueryData<MeResponse | null>(['me']);
    if (meData && meData.user.role !== 'admin') throw redirect({ to: '/calendar' });
  },
  component: () => <Screens route="admin" />,
});
const adminInstanceRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/instance',
  beforeLoad: async () => {
    const meData = queryClient.getQueryData<MeResponse | null>(['me']);
    if (meData && meData.user.role !== 'admin') throw redirect({ to: '/calendar' });
  },
  component: () => <Screens route="admin" />,
});

function isDesktop(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 1200px)').matches;
}

const backlogRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/m/backlog',
  beforeLoad: () => {
    if (isDesktop()) throw redirect({ to: '/calendar' });
  },
  component: () => <Screens route="backlog" />,
});
const upcomingRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/m/upcoming',
  beforeLoad: () => {
    if (isDesktop()) throw redirect({ to: '/calendar' });
  },
  component: () => <Screens route="upcoming" />,
});
const moreRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/m/more',
  beforeLoad: () => {
    if (isDesktop()) throw redirect({ to: '/calendar' });
  },
  component: () => <Screens route="more" />,
});

// Unknown → /calendar.
const catchAllRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '$',
  beforeLoad: () => {
    throw redirect({ to: '/calendar' });
  },
});

function Screens({ route }: { route: keyof typeof screens }) {
  const Component = screens[route];
  return Component ? <Component /> : null;
}

const routeTree = rootRoute.addChildren([
  authRoute.addChildren([
    setupRoute,
    loginRoute,
    registerRoute,
    inviteRoute,
    resetRoute,
    onboardingRoute,
  ]),
  appRoute.addChildren([
    calendarRoute,
    reportsRoute,
    reportRoute,
    settingsRoute,
    adminRoute,
    adminUsersRoute,
    adminInstanceRoute,
    backlogRoute,
    upcomingRoute,
    moreRoute,
  ]),
  catchAllRoute,
]);

export const router = createRouter({ routeTree, context: { queryClient } });
export type CalendarSearchParams = CalendarSearch;
export type { LocalDate };