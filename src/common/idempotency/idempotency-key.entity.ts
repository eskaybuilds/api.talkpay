import {
  Check,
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

export enum IdempotencyDomain {
  TRANSFERS = 'transfers',
}

// Phase 7 payouts add the steps between, so a retry resumes rather than repeats.
export enum IdempotencyRecoveryPoint {
  STARTED = 'started',
  FINISHED = 'finished',
}

@Entity('idempotency_keys')
@Index('UQ_idempotency_keys_user_id_key_domain', ['userId', 'key', 'domain'], {
  unique: true,
})
@Check('CHK_idempotency_keys_domain', `"domain" IN ('transfers')`)
@Check(
  'CHK_idempotency_keys_recovery_point',
  `"recovery_point" IN ('started', 'finished')`,
)
export class IdempotencyKey {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'varchar', length: 64 })
  key: string;

  @Column({ type: 'varchar', length: 30 })
  domain: IdempotencyDomain;

  @Column({ name: 'request_params', type: 'jsonb' })
  requestParams: Record<string, unknown>;

  @Column({ name: 'recovery_point', type: 'varchar', length: 30 })
  recoveryPoint: IdempotencyRecoveryPoint;

  @Column({ name: 'locked_at', type: 'timestamptz', nullable: true })
  lockedAt: Date | null;

  @Column({ name: 'response_code', type: 'integer', nullable: true })
  responseCode: number | null;

  @Column({ name: 'response_body', type: 'jsonb', nullable: true })
  responseBody: unknown;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
