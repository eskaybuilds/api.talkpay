import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import {
  JournalEntry,
  JournalEntryKind,
} from '../entities/journal-entry.entity';
import {
  LedgerAccount,
  LedgerAccountType,
  NormalBalance,
  SystemAccountCode,
} from '../entities/ledger-account.entity';
import { LedgerDirection, LedgerLine } from '../entities/ledger-line.entity';

export interface NewLedgerLine {
  journalEntryId: string;
  ledgerAccountId: string;
  direction: LedgerDirection;
  amountKobo: bigint;
}

// Every method takes the caller's EntityManager when it can run inside a transaction.
@Injectable()
export class LedgerRepository {
  constructor(
    @InjectEntityManager() private readonly defaultManager: EntityManager,
  ) {}

  createWalletAccount(
    walletId: string,
    currency: string,
    manager: EntityManager,
  ): Promise<LedgerAccount> {
    const accounts = manager.getRepository(LedgerAccount);
    return accounts.save(
      accounts.create({
        type: LedgerAccountType.WALLET,
        walletId,
        normalBalance: NormalBalance.CREDIT,
        currency,
      }),
    );
  }

  findWalletAccount(
    walletId: string,
    manager: EntityManager = this.defaultManager,
  ): Promise<LedgerAccount | null> {
    return manager.getRepository(LedgerAccount).findOneBy({ walletId });
  }

  findSystemAccount(
    code: SystemAccountCode,
    manager: EntityManager = this.defaultManager,
  ): Promise<LedgerAccount | null> {
    return manager.getRepository(LedgerAccount).findOneBy({ code });
  }

  insertEntry(
    reference: string,
    kind: JournalEntryKind,
    manager: EntityManager,
  ): Promise<JournalEntry> {
    const entries = manager.getRepository(JournalEntry);
    return entries.save(entries.create({ reference, kind }));
  }

  async insertLines(
    lines: NewLedgerLine[],
    manager: EntityManager,
  ): Promise<void> {
    await manager.getRepository(LedgerLine).insert(
      lines.map((line) => ({
        ...line,
        amountKobo: line.amountKobo.toString(),
      })),
    );
  }

  // Credits minus debits, summed in Postgres and returned as text so no float ever touches it.
  async netCreditsKobo(
    accountId: string,
    manager: EntityManager = this.defaultManager,
  ): Promise<bigint> {
    const rows: { net: string }[] = await manager.query(
      `SELECT coalesce(sum(CASE WHEN direction = 'credit' THEN amount_kobo ELSE -amount_kobo END), 0)::text AS net
         FROM ledger_lines
        WHERE ledger_account_id = $1`,
      [accountId],
    );
    return BigInt(rows[0].net);
  }
}
