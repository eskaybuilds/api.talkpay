import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Repository } from 'typeorm';
import { EmailVerificationCode } from '../entities/email-verification-code.entity';

@Injectable()
export class EmailVerificationCodesRepository {
  constructor(
    @InjectRepository(EmailVerificationCode)
    private readonly codes: Repository<EmailVerificationCode>,
  ) {}

  private repo(manager?: EntityManager): Repository<EmailVerificationCode> {
    return manager ? manager.getRepository(EmailVerificationCode) : this.codes;
  }

  // A resend replaces the previous code, so only one is ever usable per user.
  async replaceActive(
    userId: string,
    codeHash: string,
    expiresAt: Date,
    manager?: EntityManager,
  ): Promise<void> {
    const repo = this.repo(manager);
    await repo.delete({ userId, consumedAt: IsNull() });
    await repo.save(
      repo.create({
        userId,
        codeHash,
        expiresAt,
        failedAttempts: 0,
        consumedAt: null,
      }),
    );
  }

  // Locked so parallel guesses can't each see the same attempt count and exceed the limit together.
  findActiveForUpdate(
    userId: string,
    manager: EntityManager,
  ): Promise<EmailVerificationCode | null> {
    return manager
      .getRepository(EmailVerificationCode)
      .createQueryBuilder('code')
      .setLock('pessimistic_write')
      .where('code.userId = :userId', { userId })
      .andWhere('code.consumedAt IS NULL')
      .orderBy('code.createdAt', 'DESC')
      .getOne();
  }

  async recordFailedAttempt(id: string, manager: EntityManager): Promise<void> {
    await manager
      .getRepository(EmailVerificationCode)
      .increment({ id }, 'failedAttempts', 1);
  }

  async markConsumed(id: string, manager: EntityManager): Promise<void> {
    await manager
      .getRepository(EmailVerificationCode)
      .update({ id }, { consumedAt: new Date() });
  }
}
