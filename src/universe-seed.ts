/** Canonical UI/replay seed; an empty result lets callers try their next candidate. */
export function normalizeUniverseSeed(seed: string): string {
  const cleaned = seed.replace(/[\u0000-\u001f\u007f]/g, '')
    // Preserve valid pairs while removing units that URL serialization would replace.
    .replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, units => units.length === 2 ? units : '').trim();
  const capped = cleaned.slice(0, 80);
  const last = capped.charCodeAt(79), next = cleaned.charCodeAt(80);
  return (last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff
    ? capped.slice(0, -1)
    : capped).trim();
}
