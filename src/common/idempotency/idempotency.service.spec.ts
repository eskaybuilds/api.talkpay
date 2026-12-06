import { HttpException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  IdempotencyDomain,
  IdempotencyKey,
  IdempotencyRecoveryPoint,
} from './idempotency-key.entity';
import { IdempotencyRepository } from './idempotency.repository';
import {
  decideOnExistingKey,
  IDEMPOTENCY_LOCK_WINDOW_MS,
  IdempotencyService,
} from './idempotency.service';

const params = { recipientHandle: 'tomi', amountKobo: '500', note: null };
const now = new Date('2026-12-06T12:00:00.000Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

const existing = (over: Partial<IdempotencyKey> = {}): IdempotencyKey =>
  ({
    id: 'key-1',
    requestParams: { ...params },
    recoveryPoint: IdempotencyRecoveryPoint.STARTED,
    lockedAt: ago(1_000),
    responseCode: null,
    responseBody: null,
    ...over,
  }) as IdempotencyKey;

describe('decideOnExistingKey', () => {
  it('refuses a different body under the same key, even once finished', () => {
    const row = existing({ recoveryPoint: IdempotencyRecoveryPoint.FINISHED });
    expect(
      decideOnExistingKey(row, { ...params, amountKobo: '501' }, now),
    ).toBe('reused');
  });

  it('replays a finished request', () => {
    const row = existing({
      recoveryPoint: IdempotencyRecoveryPoint.FINISHED,
      lockedAt: null,
    });
    expect(decideOnExistingKey(row, params, now)).toBe('replay');
  });

  it('reports a fresh lock as still in progress', () => {
    const row = existing({ lockedAt: ago(IDEMPOTENCY_LOCK_WINDOW_MS) });
    expect(decideOnExistingKey(row, params, now)).toBe('in_progress');
  });

  it('reclaims a lock older than the window (a crashed request)', () => {
    const row = existing({ lockedAt: ago(IDEMPOTENCY_LOCK_WINDOW_MS + 1) });
    expect(decideOnExistingKey(row, params, now)).toBe('reclaim');
  });
});

describe('IdempotencyService.claim', () => {
  const scope = {
    userId: 'user-1',
    key: 'key-abcdefgh',
    domain: IdempotencyDomain.TRANSFERS,
  };
  let repo: jest.Mocked<
    Pick<IdempotencyRepository, 'insertStarted' | 'lockByScope' | 'relock'>
  >;
  let service: IdempotencyService;

  beforeEach(() => {
    repo = {
      insertStarted: jest.fn(),
      lockByScope: jest.fn(),
      relock: jest.fn(),
    };
    const dataSource = {
      transaction: (work: (manager: unknown) => unknown) => work({}),
    } as unknown as DataSource;
    service = new IdempotencyService(
      dataSource,
      repo as unknown as IdempotencyRepository,
    );
  });

  const codeOf = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      return ((error as HttpException).getResponse() as { code: string }).code;
    }
    throw new Error('expected a rejection');
  };

  it('acquires a new key', async () => {
    repo.insertStarted.mockResolvedValue('new-id');
    await expect(service.claim(scope, params)).resolves.toEqual({
      kind: 'acquired',
      id: 'new-id',
    });
    expect(repo.lockByScope).not.toHaveBeenCalled();
  });

  it('replays the stored response of a finished key', async () => {
    repo.insertStarted.mockResolvedValue(null);
    repo.lockByScope.mockResolvedValue(
      existing({
        recoveryPoint: IdempotencyRecoveryPoint.FINISHED,
        responseCode: 201,
        responseBody: { reference: 'TP-AAAA-BBBB' },
      }),
    );
    await expect(service.claim(scope, params)).resolves.toEqual({
      kind: 'replay',
      responseCode: 201,
      responseBody: { reference: 'TP-AAAA-BBBB' },
    });
  });

  it('answers 409 while another request holds the key', async () => {
    repo.insertStarted.mockResolvedValue(null);
    repo.lockByScope.mockResolvedValue(existing({ lockedAt: new Date() }));
    expect(await codeOf(service.claim(scope, params))).toBe(
      'IDEMPOTENCY_IN_PROGRESS',
    );
  });

  it('answers 422 for a different body', async () => {
    repo.insertStarted.mockResolvedValue(null);
    repo.lockByScope.mockResolvedValue(existing());
    expect(
      await codeOf(service.claim(scope, { ...params, amountKobo: '9' })),
    ).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('re-locks and acquires a stale key', async () => {
    repo.insertStarted.mockResolvedValue(null);
    repo.lockByScope.mockResolvedValue(
      existing({
        lockedAt: new Date(Date.now() - 2 * IDEMPOTENCY_LOCK_WINDOW_MS),
      }),
    );
    await expect(service.claim(scope, params)).resolves.toEqual({
      kind: 'acquired',
      id: 'key-1',
    });
    expect(repo.relock).toHaveBeenCalledWith('key-1', {});
  });

  it('inserts again when the key was released between the clash and the look', async () => {
    repo.insertStarted
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('second-id');
    repo.lockByScope.mockResolvedValue(null);
    await expect(service.claim(scope, params)).resolves.toEqual({
      kind: 'acquired',
      id: 'second-id',
    });
  });
});
