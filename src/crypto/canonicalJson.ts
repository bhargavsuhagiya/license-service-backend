/**
 * Canonical JSON: deterministic, byte-for-byte serialization.
 *
 * Signing (backend) and verifying (SDK + Portals) must hash the EXACT same bytes, so both
 * sides serialize the payload the same way: object keys sorted lexicographically (recursively),
 * arrays kept in order, no insignificant whitespace. This is the single most common source of
 * "verifies on the server but not in the app" bugs — so it lives in one shared helper.
 *
 * NOTE: keep this implementation identical in the SDK and Portal copies.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === "object") {
    const input = value as Record<string, unknown>;
    return Object.keys(input)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortDeep(input[key]);
        return acc;
      }, {});
  }
  // Primitives (string | number | boolean | null) are returned as-is.
  return value;
}
