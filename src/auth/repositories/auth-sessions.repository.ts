import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, MoreThan, Not, Repository } from 'typeorm';
import { AuthSession } from '../entities/auth-session.entity';

export type NewAuthSession = Pick<
  AuthSession,
  | 'id'
  | 'userId'
  | 'refreshTokenHash'
  | 'familyId'
  | 'deviceName'
  | 'deviceType'
  | 'ipAddress'
  | 'userAgent'
  | 'expiresAt'
>;

@Injectable()
export class AuthSessionsRepository {
  constructor(
    @InjectRepository(AuthSession)
    private readonly sessions: Repository<AuthSession>,
  ) {}

  private repo(manager?: EntityManager): Repository<AuthSession> {
    return manager ? manager.getRepository(AuthSession) : this.sessions;
  }

  create(data: NewAuthSession, manager?: EntityManager): Promise<AuthSession> {
    const repo = this.repo(manager);
    return repo.save(
      repo.create({
        ...data,
        replacedBySessionId: null,
        lastUsedAt: null,
        revokedAt: null,
      }),
    );
  }

  // Row-locked so two refreshes racing with the same token can't both rotate it.
  findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<AuthSession | null> {
    return manager
      .getRepository(AuthSession)
      .createQueryBuilder('session')
      .setLock('pessimistic_write')
      .where('session.id = :id', { id })
      .getOne();
  }

  // The JWT guard's check: the access token's session must still be live.
  findActive(id: string, userId: string): Promise<AuthSession | null> {
    return this.sessions.findOneBy({
      id,
      userId,
      revokedAt: IsNull(),
      expiresAt: MoreThan(new Date()),
    });
  }

  listActive(userId: string): Promise<AuthSession[]> {
    return this.sessions.find({
      where: { userId, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: { createdAt: 'DESC' },
    });
  }

  // A family's first session is the original sign-in; its id is the familyId.
  findByIds(ids: string[]): Promise<AuthSession[]> {
    return ids.length
      ? this.sessions.findBy({ id: In(ids) })
      : Promise.resolve([]);
  }

  async markRotated(
    id: string,
    replacedBySessionId: string,
    manager: EntityManager,
  ): Promise<void> {
    const now = new Date();
    await manager
      .getRepository(AuthSession)
      .update({ id }, { revokedAt: now, lastUsedAt: now, replacedBySessionId });
  }

  async revokeFamily(
    familyId: string,
    reusedSessionId: string,
    manager: EntityManager,
  ): Promise<void> {
    const repo = manager.getRepository(AuthSession);
    const now = new Date();
    await repo.update({ familyId, revokedAt: IsNull() }, { revokedAt: now });
    await repo.update({ id: reusedSessionId }, { reuseDetectedAt: now });
  }

  // Scoped by user in the query: someone else's session id simply isn't found (404, not 403).
  async revokeForUser(id: string, userId: string): Promise<boolean> {
    const result = await this.sessions.update(
      { id, userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    return (result.affected ?? 0) > 0;
  }

  async revokeAllOthersForUser(
    userId: string,
    currentSessionId: string,
  ): Promise<number> {
    const result = await this.sessions.update(
      { userId, id: Not(currentSessionId), revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    return result.affected ?? 0;
  }
}
