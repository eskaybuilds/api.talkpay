const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export const isValidIdempotencyKey = (key: unknown): key is string =>
  typeof key === 'string' && IDEMPOTENCY_KEY_PATTERN.test(key);

// jsonb doesn't keep key order, so a stored body only equals a resent one once both are sorted.
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, child]) => [key, canonicalize(child)]),
    );
  }
  return value;
}

export const isSameRequest = (
  stored: Record<string, unknown>,
  incoming: Record<string, unknown>,
): boolean =>
  JSON.stringify(canonicalize(stored)) ===
  JSON.stringify(canonicalize(incoming));
