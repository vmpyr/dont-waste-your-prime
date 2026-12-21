import { UserSettingsSchema, type UserSettings } from '@prime/contracts';
import type { UserSettingsTable } from '../db/schema.ts';
import { nowMs, serializeJson, type ScopedCtx } from './mappers.ts';

function parseSettings(raw: string): UserSettings {
  const data: unknown = JSON.parse(raw);
  if (data != null && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    if (obj.nightRender === 'hidden') obj.nightRender = 'collapsed';
  }
  return UserSettingsSchema.parse(data);
}

export interface SettingsRowMeta {
  settings: UserSettings;
  version: number;
}

export interface SettingsRepo {
  /** Parsed+validated settings for the user (never null after setup). */
  get(): Promise<UserSettings>;
  /** Settings plus the stored version (for LWW checks); null when no row yet. */
  getWithMeta(): Promise<SettingsRowMeta | null>;
  /** Persist a full settings object, bumping updated_at/version. */
  update(settings: UserSettings): Promise<UserSettings>;
}

export function settingsRepo(ctx: ScopedCtx): SettingsRepo {
  const { db, userId } = ctx;
  return {
    async get(): Promise<UserSettings> {
      const row = await db
        .selectFrom('user_settings')
        .selectAll()
        .where('user_id', '=', userId)
        .executeTakeFirst();
      return row ? parseSettings(row.data) : UserSettingsSchema.parse({});
    },
    async getWithMeta() {
      const row = await db
        .selectFrom('user_settings')
        .selectAll()
        .where('user_id', '=', userId)
        .executeTakeFirst();
      return row
        ? { settings: parseSettings(row.data), version: row.version }
        : null;
    },
    async update(settings: UserSettings): Promise<UserSettings> {
      // Keep the indexed feed-lookup column in sync with the JSON blob.
      await db
        .updateTable('users')
        .set({ ics_all_token: settings.icsAllToken ?? null })
        .where('id', '=', userId)
        .execute();
      const existing = await db
        .selectFrom('user_settings')
        .select('user_id')
        .where('user_id', '=', userId)
        .executeTakeFirst();
      const base: Omit<UserSettingsTable, 'data' | 'version' | 'updated_at'> = {
        user_id: userId,
      };
      const serialized = serializeJson(settings);
      if (existing) {
        await db
          .updateTable('user_settings')
          .set({
            ...base,
            data: serialized,
            updated_at: nowMs(),
            version: (eb) => eb('version', '+', 1),
          })
          .where('user_id', '=', userId)
          .execute();
      } else {
        await db
          .insertInto('user_settings')
          .values({ ...base, data: serialized, version: 1, updated_at: nowMs() })
          .execute();
      }
      return settings;
    },
  };
}
