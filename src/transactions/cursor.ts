import { isUUID } from 'class-validator';
import { TransactionCursor } from './repositories/transactions.repository';

// Opaque to the client: base64url of "<createdAt ISO>|<id>". Null when it doesn't decode cleanly.
export const encodeCursor = (cursor: TransactionCursor): string =>
  Buffer.from(`${cursor.createdAt.toISOString()}|${cursor.id}`).toString(
    'base64url',
  );

export function decodeCursor(value: string): TransactionCursor | null {
  const [iso, id, ...rest] = Buffer.from(value, 'base64url')
    .toString('utf8')
    .split('|');
  if (rest.length || !iso || !id || !isUUID(id)) return null;
  const createdAt = new Date(iso);
  if (Number.isNaN(createdAt.getTime()) || createdAt.toISOString() !== iso)
    return null;
  return { createdAt, id };
}
