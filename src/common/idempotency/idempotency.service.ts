import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { apiError, ApiErrorCode } from '../errors/api-error';
import {
  IdempotencyKey,
  IdempotencyRecoveryPoint,
} from './idempotency-key.entity';
import {
  IdempotencyRepository,
  IdempotencyScope,
} from './idempotency.repository';
import { isSameRequest } from './idempotency.utils';

// Long enough for any transfer to finish; short enough that a crashed request's retry isn't stuck for long.
export const IDEMPOTENCY_LOCK_WINDOW_MS = 60_000;

export type IdempotencyClaim =
  | { kind: 'acquired'; id: string }
  | { kind: 'replay'; responseCode: number; responseBody: unknown };

export type ExistingKeyDecision =
  'reused' | 'replay' | 'in_progress' | 'reclaim';

export function decideOnExistingKey(
  existing: Pick<
    IdempotencyKey,
    'requestParams' | 'recoveryPoint' | 'lockedAt'
  >,
  requestParams: Record<string, unknown>,
  now: Date,
): ExistingKeyDecision {
  if (!isSameRequest(existing.requestParams, requestParams)) return 'reused';
  if (existing.recoveryPoint === IdempotencyRecoveryPoint.FINISHED)
    return 'replay';
  const staleBefore = now.getTime() - IDEMPOTENCY_LOCK_WINDOW_MS;
  if (existing.lockedAt && existing.lockedAt.getTime() >= staleBefore)
    return 'in_progress';
  return 'reclaim';
}

const inProgress = () =>
  apiError(
    HttpStatus.CONFLICT,
    ApiErrorCode.IDEMPOTENCY_IN_PROGRESS,
    'A request with this Idempotency-Key is still running. Retry shortly with the same key.',
  );

@Injectable()
export class IdempotencyService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly keys: IdempotencyRepository,
  ) {}

  async claim(
    scope: IdempotencyScope,
    requestParams: Record<string, unknown>,
  ): Promise<IdempotencyClaim> {
    // Two rounds: the key can be released between our failed insert and our look at it.
    for (let round = 0; round < 2; round++) {
      const id = await this.keys.insertStarted(scope, requestParams);
      if (id) return { kind: 'acquired', id };

      const claim = await this.dataSource.transaction(async (manager) => {
        const existing = await this.keys.lockByScope(scope, manager);
        if (!existing) return null;
        switch (decideOnExistingKey(existing, requestParams, new Date())) {
          case 'reused':
            throw apiError(
              HttpStatus.UNPROCESSABLE_ENTITY,
              ApiErrorCode.IDEMPOTENCY_KEY_REUSED,
              'This Idempotency-Key was already used for a different request.',
            );
          case 'replay':
            return {
              kind: 'replay',
              responseCode: existing.responseCode ?? HttpStatus.OK,
              responseBody: existing.responseBody,
            } as const;
          case 'in_progress':
            throw inProgress();
          case 'reclaim':
            await this.keys.relock(existing.id, manager);
            return { kind: 'acquired', id: existing.id } as const;
        }
      });
      if (claim) return claim;
    }
    throw inProgress();
  }

  // Call inside the money transaction, so the stored response commits or rolls back with the money.
  finish(
    id: string,
    responseCode: number,
    responseBody: unknown,
    manager: EntityManager,
  ): Promise<void> {
    return this.keys.markFinished(id, responseCode, responseBody, manager);
  }

  release(id: string): Promise<void> {
    return this.keys.deleteIfStarted(id);
  }
}
