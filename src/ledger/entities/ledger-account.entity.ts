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
import { Wallet } from '../../wallets/entities/wallet.entity';

export enum LedgerAccountType {
  WALLET = 'wallet',
  SYSTEM = 'system',
}

// Which side increases the balance. A wallet is money TalkPay owes its user (credit-normal);
// seed_funding is where test money comes from, so it grows by debits.
export enum NormalBalance {
  CREDIT = 'credit',
  DEBIT = 'debit',
}

export enum SystemAccountCode {
  SEED_FUNDING = 'seed_funding',
}

@Entity('ledger_accounts')
@Check(
  'CHK_ledger_accounts_owner',
  `("type" = 'wallet' AND "wallet_id" IS NOT NULL AND "code" IS NULL) OR ("type" = 'system' AND "code" IS NOT NULL AND "wallet_id" IS NULL)`,
)
@Check('CHK_ledger_accounts_type', `"type" IN ('wallet', 'system')`)
@Check(
  'CHK_ledger_accounts_normal_balance',
  `"normal_balance" IN ('credit', 'debit')`,
)
export class LedgerAccount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 20 })
  type: LedgerAccountType;

  @Index('UQ_ledger_accounts_wallet_id', { unique: true })
  @Column({ name: 'wallet_id', type: 'uuid', nullable: true })
  walletId: string | null;

  @ManyToOne(() => Wallet, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'wallet_id' })
  wallet?: Wallet;

  @Index('UQ_ledger_accounts_code', { unique: true })
  @Column({ type: 'varchar', length: 64, nullable: true })
  code: string | null;

  @Column({ name: 'normal_balance', type: 'varchar', length: 6 })
  normalBalance: NormalBalance;

  @Column({ type: 'char', length: 3, default: 'NGN' })
  currency: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
