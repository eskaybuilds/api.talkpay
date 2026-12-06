import { randomInt } from 'node:crypto';
import { QueryFailedError } from 'typeorm';

// Crockford base32: no I, L, O or U, so a reference read aloud to support can't be misheard.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const TRANSACTION_REFERENCE_PATTERN =
  /^TP-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

const block = (): string =>
  Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(
    '',
  );

// The design's format, e.g. TP-8F2K-91QD: 40 random bits; the unique index catches the rare clash.
export const newTransactionReference = (): string => `TP-${block()}-${block()}`;

// A clash aborts the Postgres transaction, so the caller retries with a fresh one.
export function isTransactionReferenceClash(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as {
    code?: string;
    constraint?: string;
  };
  return (
    driverError.code === '23505' &&
    driverError.constraint === 'UQ_transactions_reference'
  );
}
