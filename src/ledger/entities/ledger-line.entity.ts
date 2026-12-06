import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { JournalEntry } from './journal-entry.entity';
import { LedgerAccount } from './ledger-account.entity';

export enum LedgerDirection {
  DEBIT = 'debit',
  CREDIT = 'credit',
}

@Entity('ledger_lines')
@Check('CHK_ledger_lines_amount_positive', `"amount_kobo" > 0`)
@Check('CHK_ledger_lines_direction', `"direction" IN ('debit', 'credit')`)
export class LedgerLine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_ledger_lines_journal_entry_id')
  @Column({ name: 'journal_entry_id', type: 'uuid' })
  journalEntryId: string;

  @ManyToOne(() => JournalEntry, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'journal_entry_id' })
  journalEntry?: JournalEntry;

  @Index('IDX_ledger_lines_ledger_account_id')
  @Column({ name: 'ledger_account_id', type: 'uuid' })
  ledgerAccountId: string;

  @ManyToOne(() => LedgerAccount, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'ledger_account_id' })
  ledgerAccount?: LedgerAccount;

  @Column({ type: 'varchar', length: 6 })
  direction: LedgerDirection;

  // pg returns bigint as a string; convert with BigInt(), never Number().
  @Column({ name: 'amount_kobo', type: 'bigint' })
  amountKobo: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
