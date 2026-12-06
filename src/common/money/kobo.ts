// Amounts cross JSON as strings of kobo: a JSON number loses precision above 2^53 and invites floats.
const POSITIVE_KOBO = /^[1-9]\d*$/;
const BIGINT_MAX = 9223372036854775807n;

// Null for anything that isn't a whole, positive number of kobo that fits a Postgres bigint.
export function parsePositiveKobo(value: unknown): bigint | null {
  if (typeof value !== 'string' || !POSITIVE_KOBO.test(value)) return null;
  const kobo = BigInt(value);
  return kobo <= BIGINT_MAX ? kobo : null;
}
