import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

export const sha256Hex = (value: string): string =>
  createHash('sha256').update(value).digest('hex');

// Compares two hex digests in constant time, so response timing doesn't reveal how many characters matched.
export const hashesMatch = (a: string, b: string): boolean => {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
};

export const generateVerificationCode = (): string =>
  randomInt(0, 1_000_000).toString().padStart(6, '0');

export interface RefreshToken {
  sessionId: string;
  secret: string;
}

// `<sessionId>.<secret>`: the id finds the row, the secret proves possession. Only sha256(secret) is stored.
export const createRefreshToken = (
  sessionId: string,
): { token: string; secretHash: string } => {
  const secret = randomBytes(32).toString('base64url');
  return { token: `${sessionId}.${secret}`, secretHash: sha256Hex(secret) };
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const parseRefreshToken = (token: string): RefreshToken | null => {
  const [sessionId, secret, extra] = token.split('.');
  if (extra !== undefined || !sessionId || !secret || !UUID.test(sessionId))
    return null;
  return { sessionId, secret };
};
