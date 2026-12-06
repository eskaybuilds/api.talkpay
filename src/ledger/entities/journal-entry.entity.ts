import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum JournalEntryKind {
  SEED_FUNDING = 'seed_funding',
  P2P_TRANSFER = 'p2p_transfer',
}

// Append-only, like its lines: a mistake is corrected by a reversing entry (enforced by trigger).
@Entity('journal_entries')
export class JournalEntry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // The last line of defence against double-posting, whatever happens above it.
  @Index('UQ_journal_entries_reference', { unique: true })
  @Column({ type: 'varchar', length: 100 })
  reference: string;

  @Column({ type: 'varchar', length: 40 })
  kind: JournalEntryKind;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
