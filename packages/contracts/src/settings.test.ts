import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, UserSettingsPatchSchema, UserSettingsSchema } from './settings.ts';

describe('UserSettings defaults', () => {
  const settings = UserSettingsSchema.parse({});

  it('parses from an empty object with timezone UTC', () => {
    expect(settings.timezone).toBe('UTC');
    expect(DEFAULT_SETTINGS.timezone).toBe('UTC');
  });

  it('matches defaults', () => {
    expect(settings.weekStart).toBeNull();
    expect(settings.hour12).toBeNull();
    expect(settings.dayBoundaries).toEqual({
      perWeekday: false,
      default: { start: '08:00', end: '00:00' },
      days: {
        1: { start: '08:00', end: '00:00' },
        2: { start: '08:00', end: '00:00' },
        3: { start: '08:00', end: '00:00' },
        4: { start: '08:00', end: '00:00' },
        5: { start: '08:00', end: '00:00' },
        6: { start: '08:00', end: '00:00' },
        7: { start: '08:00', end: '00:00' },
      },
    });
    expect(settings.nightRender).toBe('collapsed');
    expect(settings.granularityMin).toBe(15);
    expect(settings.defaultViewDesktop).toBe('week');
    expect(settings.defaultViewMobile).toBe('day');
    expect(settings.defaultEstimateMin).toBe(60);
    expect(settings.defaultPriority).toBe(3);
    expect(settings.bufferMin).toBe(10);
    expect(settings.missedGraceMin).toBe(30);
    expect(settings.latePrefillMin).toBe(360);
    expect(settings.autoSkipAfterMin).toBe(1440);
    expect(settings.reflectionThreshold).toBe(0.25);
    expect(settings.hiddenAsBusy).toBe(true);
    expect(settings.learnFromHistory).toBe(true);
    expect(settings.learnFromRejections).toBe(true);
    expect(settings.learnMinWindowMin).toBe(30);
    expect(settings.learnHits).toBe(3);
    expect(settings.learnWeeks).toBe(4);
    expect(settings.breakOverlay).toBe(false);
    expect(settings.defaultReminders).toEqual([]);
    expect(settings.quietNight).toBe(true);
    expect(settings.upcomingDays).toBe(7);
    expect(settings.showWeekNumbers).toBe(false);
    expect(settings.onboardingDone).toBe(false);
    expect(settings.theme).toBe('system');
    expect(settings.resolvedLocale).toEqual({ hour12: false, weekStart: 1 });
    expect(settings.monthShowRoutines).toBe(true);
    expect(settings.avatarColor).toBe('indigo');
  });

  it('DEFAULT_SETTINGS equals the parsed empty object', () => {
    expect(DEFAULT_SETTINGS).toEqual(settings);
  });

  it('accepts collapsed and expanded nightRender, rejects hidden', () => {
    expect(UserSettingsSchema.parse({ nightRender: 'collapsed' }).nightRender).toBe('collapsed');
    expect(UserSettingsSchema.parse({ nightRender: 'expanded' }).nightRender).toBe('expanded');
    expect(UserSettingsSchema.safeParse({ nightRender: 'hidden' }).success).toBe(false);
  });

  it('patch schema leaves absent keys absent', () => {
    const patch = UserSettingsPatchSchema.parse({});
    expect(patch).toEqual({});
    const partial = UserSettingsPatchSchema.parse({ timezone: 'Europe/Berlin' });
    expect(partial).toEqual({ timezone: 'Europe/Berlin' });
  });

  it('patch schema rejects icsAllToken (rotate-only via its endpoint)', () => {
    expect('icsAllToken' in UserSettingsPatchSchema.shape).toBe(false);
    // Unknown keys are stripped, so a stray icsAllToken is ignored, not stored.
    const stripped = UserSettingsPatchSchema.parse({ theme: 'dark', icsAllToken: 'guessable' });
    expect('icsAllToken' in stripped).toBe(false);
  });
});
