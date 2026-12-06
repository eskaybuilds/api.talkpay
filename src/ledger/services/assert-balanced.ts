import { LedgerDirection } from '../entities/ledger-line.entity';
import { UnbalancedEntryError } from '../ledger.errors';

export interface LedgerLineInput {
  accountId: string;
  direction: LedgerDirection;
  amountKobo: bigint;
}

// The app-side check; a deferred trigger repeats it at commit for anything that bypasses this.
export function assertBalanced(lines: readonly LedgerLineInput[]): void {
  if (lines.length < 2) {
    throw new UnbalancedEntryError('an entry needs at least two lines');
  }

  let debits = 0n;
  let credits = 0n;
  const debited = new Set<string>();
  const credited = new Set<string>();

  for (const line of lines) {
    if (typeof line.amountKobo !== 'bigint') {
      throw new UnbalancedEntryError('amounts must be bigint kobo');
    }
    if (line.amountKobo <= 0n) {
      throw new UnbalancedEntryError('every amount must be positive');
    }
    if (line.direction === LedgerDirection.DEBIT) {
      debits += line.amountKobo;
      debited.add(line.accountId);
    } else if (line.direction === LedgerDirection.CREDIT) {
      credits += line.amountKobo;
      credited.add(line.accountId);
    } else {
      throw new UnbalancedEntryError('direction must be debit or credit');
    }
  }

  if (debits !== credits) {
    throw new UnbalancedEntryError(
      `debits (${debits}) and credits (${credits}) differ`,
    );
  }
  for (const accountId of debited) {
    if (credited.has(accountId)) {
      throw new UnbalancedEntryError(
        'an account cannot be debited and credited in one entry',
      );
    }
  }
}
