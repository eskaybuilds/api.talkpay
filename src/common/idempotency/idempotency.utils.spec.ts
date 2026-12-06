import { isSameRequest, isValidIdempotencyKey } from './idempotency.utils';

describe('idempotency utils', () => {
  it.each([
    '0b6f7f3e-6a51-4c5e-9d3b-2f1c8e7a9b10',
    'abcdefgh',
    'A_b-9'.padEnd(64, 'x'),
  ])('accepts the key %p', (key) =>
    expect(isValidIdempotencyKey(key)).toBe(true),
  );

  it.each([
    [undefined, 'missing'],
    ['', 'empty'],
    ['short', 'under 8'],
    ['x'.repeat(65), 'over 64'],
    ['has space1', 'a space'],
    ['emoji🙂abc', 'non-ASCII'],
    [12345678, 'not a string'],
  ])('rejects %p (%s)', (key, _reason) =>
    expect(isValidIdempotencyKey(key)).toBe(false),
  );

  it('treats bodies with the same fields in any order as the same request', () => {
    expect(
      isSameRequest(
        { recipientHandle: 'tomi', amountKobo: '500', note: null },
        { note: null, amountKobo: '500', recipientHandle: 'tomi' },
      ),
    ).toBe(true);
  });

  it('sorts nested objects too', () => {
    expect(isSameRequest({ a: { y: 1, x: 2 } }, { a: { x: 2, y: 1 } })).toBe(
      true,
    );
  });

  it.each([
    [{ amountKobo: '501' }, 'a different amount'],
    [{ amountKobo: '500', note: 'hi' }, 'an added field'],
    [{ amountKobo: 500 }, 'a number instead of a string'],
  ])('tells %p apart (%s)', (incoming, _reason) =>
    expect(isSameRequest({ amountKobo: '500' }, incoming)).toBe(false),
  );
});
