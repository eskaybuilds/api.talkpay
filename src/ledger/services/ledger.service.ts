import { Injectable } from '@nestjs/common';
import { EntityManager, QueryFailedError } from 'typeorm';
import {
  JournalEntry,
  JournalEntryKind,
} from '../entities/journal-entry.entity';
import {
  LedgerAccount,
  NormalBalance,
} from '../entities/ledger-account.entity';
import { DuplicateJournalReferenceError } from '../ledger.errors';
import { LedgerRepository } from '../repositories/ledger.repository';
import { assertBalanced, LedgerLineInput } from './assert-balanced';

export interface PostEntryInput {
  reference: string;
  kind: JournalEntryKind;
  lines: LedgerLineInput[];
}

const UNIQUE_VIOLATION = '23505';

@Injectable()
export class LedgerService {
  constructor(private readonly ledger: LedgerRepository) {}

  // Runs inside the caller's transaction: the use case owns it, so the entry commits or rolls back
  // together with whatever else that action changes.
  async post(
    manager: EntityManager,
    input: PostEntryInput,
  ): Promise<JournalEntry> {
    assertBalanced(input.lines);

    let entry: JournalEntry;
    try {
      entry = await this.ledger.insertEntry(
        input.reference,
        input.kind,
        manager,
      );
    } catch (error) {
      if (isDuplicateReference(error)) {
        throw new DuplicateJournalReferenceError(input.reference);
      }
      throw error;
    }

    await this.ledger.insertLines(
      input.lines.map((line) => ({
        journalEntryId: entry.id,
        ledgerAccountId: line.accountId,
        direction: line.direction,
        amountKobo: line.amountKobo,
      })),
      manager,
    );
    return entry;
  }

  async balanceOf(
    account: LedgerAccount,
    manager?: EntityManager,
  ): Promise<bigint> {
    const net = await this.ledger.netCreditsKobo(account.id, manager);
    return account.normalBalance === NormalBalance.CREDIT ? net : -net;
  }

  openWalletAccount(
    walletId: string,
    currency: string,
    manager: EntityManager,
  ): Promise<LedgerAccount> {
    return this.ledger.createWalletAccount(walletId, currency, manager);
  }
}

function isDuplicateReference(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as {
    code?: string;
    constraint?: string;
  };
  return (
    driverError.code === UNIQUE_VIOLATION &&
    driverError.constraint === 'UQ_journal_entries_reference'
  );
}
