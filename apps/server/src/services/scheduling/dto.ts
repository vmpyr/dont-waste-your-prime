import type { BlockDTO } from '@prime/contracts';
import type { BlockDomain } from '../../repos/blocks.ts';

/** Blocks repo domain → wire DTO. */
export function toBlockDTO(b: BlockDomain): BlockDTO {
  return {
    id: b.id,
    kind: b.kind,
    name: b.name,
    weekdays: b.weekdays,
    start: b.start,
    end: b.end,
    confidence: b.confidence,
    source: b.source,
    suppressed: b.suppressed,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
    version: b.version,
  };
}
