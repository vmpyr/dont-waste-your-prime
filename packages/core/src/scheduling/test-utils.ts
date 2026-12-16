import type { BoundarySettings, UserSettings } from '@prime/contracts';

const dayBoundary = { start: '08:00', end: '00:00' } as const;
const days = {
  1: dayBoundary,
  2: dayBoundary,
  3: dayBoundary,
  4: dayBoundary,
  5: dayBoundary,
  6: dayBoundary,
  7: dayBoundary,
} as const;

/** Full UserSettings matching DEFAULT_SETTINGS defaults (08:00→00:00, granularity 15, buffer 10). */
export function makeSettings(over: Partial<UserSettings> = {}): UserSettings {
  return {
    timezone: 'UTC',
    hour12: null,
    weekStart: null,
    resolvedLocale: { hour12: false, weekStart: 1 },
    theme: 'system',
    dayBoundaries: { perWeekday: false, default: dayBoundary, days: days as unknown as BoundarySettings['days'] },
    nightRender: 'collapsed',
    granularityMin: 15,
    defaultViewDesktop: 'week',
    defaultViewMobile: 'day',
    upcomingDays: 7,
    showWeekNumbers: false,
    defaultEstimateMin: 60,
    defaultPriority: 3,
    bufferMin: 10,
    missedGraceMin: 30,
    latePrefillMin: 360,
    autoSkipAfterMin: 1440,
    reflectionThreshold: 0.25,
    hiddenAsBusy: true,
    learnFromHistory: true,
    learnFromRejections: true,
    learnMinWindowMin: 30,
    learnHits: 3,
    learnWeeks: 4,
    breakOverlay: false,
    defaultReminders: [],
    quietNight: true,
    onboardingDone: false,
    lastUsedSpaceId: null,
    icsAllToken: null,
    sidebarCollapsed: false,
    monthShowRoutines: true,
    avatarColor: 'indigo',
    ...over,
  };
}

/** 7×96 matrix with high (1.0) productivity in every weekday's 09:00–11:00. */
export function morningProductivity(): number[] {
  const p = new Array(672).fill(0);
  for (let d = 0; d < 7; d++) for (let bin = 36; bin < 44; bin++) p[d * 96 + bin] = 1;
  return p;
}

/** 7×96 all-zero matrix (no history). */
export function emptyProductivity(): number[] {
  return new Array(672).fill(0);
}