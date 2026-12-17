import { aesDecrypt } from '../../crypto/aesgcm.ts';
import type { DerivedKeys } from '../../crypto/secret.ts';
import type { ChannelDomain } from '../../repos/reminders.ts';

/** Thrown when a channel config cannot be decrypted (e.g. secret key changed). */
export class ChannelConfigError extends Error {
  constructor() {
    super('channel config cannot be decrypted');
    this.name = 'ChannelConfigError';
  }
}

/** Decrypt the AES-GCM channel config blob and JSON-parse it. */
export function decryptChannelConfig(
  channel: ChannelDomain,
  keys: DerivedKeys,
): Record<string, unknown> {
  try {
    return JSON.parse(aesDecrypt(channel.config, keys.aesKey)) as Record<string, unknown>;
  } catch {
    // Never surface the plaintext (JSON.parse messages include a snippet).
    throw new ChannelConfigError();
  }
}
