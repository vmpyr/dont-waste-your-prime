// Occurrence-key helpers (event instance keys like 'ev-coach@2026-12-16').
/** Extract the occurrence LocalDate from an instance key; null when absent. */
export function occurrenceDateOf(occurrenceKey: string | null | undefined): string | null {
  if (!occurrenceKey) return null;
  const at = occurrenceKey.indexOf('@');
  if (at === -1) return occurrenceKey;
  return occurrenceKey.slice(at + 1);
}
