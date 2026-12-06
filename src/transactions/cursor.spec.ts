import { decodeCursor, encodeCursor } from './cursor';

describe('transaction cursor', () => {
  const cursor = {
    createdAt: new Date('2026-12-06T10:15:30.123Z'),
    id: '0b6f8c1e-3a4d-4f5e-9a7b-2c1d0e9f8a7b',
  };

  it('round-trips to the millisecond', () => {
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each([
    ['garbage', 'not-a-cursor'],
    ['no id', Buffer.from('2026-12-06T10:15:30.123Z').toString('base64url')],
    [
      'bad id',
      Buffer.from('2026-12-06T10:15:30.123Z|nope').toString('base64url'),
    ],
    ['bad date', Buffer.from(`yesterday|${cursor.id}`).toString('base64url')],
    [
      'extra parts',
      Buffer.from(`2026-12-06T10:15:30.123Z|${cursor.id}|x`).toString(
        'base64url',
      ),
    ],
  ])('rejects %s', (_label, value) => {
    expect(decodeCursor(value)).toBeNull();
  });
});
