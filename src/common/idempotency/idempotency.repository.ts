import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager, QueryFailedError } from 'typeorm';
import {
  IdempotencyDomain,
  IdempotencyKey,
  IdempotencyRecoveryPoint,
} from './idempotency-key.entity';

export interface IdempotencyScope {
  userId: string;
  key: string;
  domain: IdempotencyDomain;
}

@Injectable()
export class IdempotencyRepository {
  constructor(
    @InjectEntityManager() private readonly defaultManager: EntityManager,
  ) {}

  // Null when the key already exists: the unique index, not a prior SELECT, decides who claimed it first.
  async insertStarted(
    scope: IdempotencyScope,
    requestParams: Record<string, unknown>,
  ): Promise<string | null> {
    try {
      const result = await this.defaultManager
        .getRepository(IdempotencyKey)
        .insert({
          ...scope,
          requestParams: requestParams as object,
          recoveryPoint: IdempotencyRecoveryPoint.STARTED,
          lockedAt: new Date(),
        });
      return (result.identifiers[0] as { id: string }).id;
    } catch (error) {
      if (isScopeClash(error)) return null;
      throw error;
    }
  }

  lockByScope(
    scope: IdempotencyScope,
    manager: EntityManager,
  ): Promise<IdempotencyKey | null> {
    return manager
      .getRepository(IdempotencyKey)
      .createQueryBuilder('k')
      .where(
        'k.user_id = :userId AND k.key = :key AND k.domain = :domain',
        scope,
      )
      .setLock('pessimistic_write')
      .getOne();
  }

  async relock(id: string, manager: EntityManager): Promise<void> {
    await manager
      .getRepository(IdempotencyKey)
      .update({ id }, { lockedAt: new Date() });
  }

  async markFinished(
    id: string,
    responseCode: number,
    responseBody: unknown,
    manager: EntityManager,
  ): Promise<void> {
    await manager.getRepository(IdempotencyKey).update(
      { id },
      {
        recoveryPoint: IdempotencyRecoveryPoint.FINISHED,
        lockedAt: null,
        responseCode,
        responseBody: responseBody as object,
      },
    );
  }

  // Only while still started: a finished row means the money moved, whatever the caller saw.
  async deleteIfStarted(id: string): Promise<void> {
    await this.defaultManager.getRepository(IdempotencyKey).delete({
      id,
      recoveryPoint: IdempotencyRecoveryPoint.STARTED,
    });
  }
}

function isScopeClash(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as {
    code?: string;
    constraint?: string;
  };
  return (
    driverError.code === '23505' &&
    driverError.constraint === 'UQ_idempotency_keys_user_id_key_domain'
  );
}
