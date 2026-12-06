import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

export enum WalletStatus {
  ACTIVE = 'active',
}

@Entity('wallets')
export class Wallet {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // One wallet per user. RESTRICT: a wallet will carry ledger history, so deleting its user must not delete it.
  @Index('UQ_wallets_user_id', { unique: true })
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  // ManyToOne + the unique index above, because OneToOne adds a second, redundant unique constraint.
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  // Permanent once claimed (decided 2026-12-05); there is no update path.
  @Index('UQ_wallets_handle', { unique: true })
  @Column({ type: 'varchar', length: 30 })
  handle: string;

  @Column({ type: 'char', length: 3, default: 'NGN' })
  currency: string;

  @Column({ type: 'varchar', length: 20, default: WalletStatus.ACTIVE })
  status: WalletStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
