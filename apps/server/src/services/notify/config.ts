import { aesDecrypt } from '../../crypto/aesgcm.ts';
import type { DerivedKeys } from '../../crypto/secret.ts';
import type { ChannelDomain } from '../../repos/reminders.ts';

/** Decrypt the AES-GCM channel config blob and JSON-parse it. */
export function decryptChannelConfig(channel: ChannelDomain, keys: DerivedKeys): Record<string, unknown> {
  return JSON.parse(aesDecrypt(channel.config, keys.aesKey)) as Record<string, unknown>;
}
