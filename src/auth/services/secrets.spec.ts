import {
  createRefreshToken,
  generateVerificationCode,
  hashesMatch,
  parseRefreshToken,
  sha256Hex,
} from './secrets';

describe('secrets', () => {
  it('generates 6-digit codes, zero-padded', () => {
    for (let i = 0; i < 200; i++)
      expect(generateVerificationCode()).toMatch(/^\d{6}$/);
  });

  it('matches equal digests and rejects different or malformed ones', () => {
    const digest = sha256Hex('123456');
    expect(hashesMatch(digest, sha256Hex('123456'))).toBe(true);
    expect(hashesMatch(digest, sha256Hex('123457'))).toBe(false);
    expect(hashesMatch(digest, 'abc')).toBe(false);
  });

  it('round-trips a refresh token and stores only the hash of its secret', () => {
    const sessionId = '6f1c2b0e-1d2a-4f6b-9c3d-2a1b0c9d8e7f';
    const { token, secretHash } = createRefreshToken(sessionId);
    const parsed = parseRefreshToken(token);

    expect(parsed?.sessionId).toBe(sessionId);
    expect(sha256Hex(parsed!.secret)).toBe(secretHash);
    expect(token).not.toContain(secretHash);
  });

  it.each([
    '',
    'not-a-token',
    'abc.def',
    '6f1c2b0e-1d2a-4f6b-9c3d-2a1b0c9d8e7f',
    '6f1c2b0e-1d2a-4f6b-9c3d-2a1b0c9d8e7f.a.b',
  ])('rejects the malformed refresh token %p', (token) =>
    expect(parseRefreshToken(token)).toBeNull(),
  );
});
