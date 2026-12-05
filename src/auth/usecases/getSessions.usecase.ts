import { Injectable } from '@nestjs/common';
import { SessionDto } from '../dto/session.dto';
import { AuthContext } from '../interfaces/auth-context';
import { AuthSessionsRepository } from '../repositories/auth-sessions.repository';

@Injectable()
export class GetSessionsUsecase {
  constructor(private readonly sessions: AuthSessionsRepository) {}

  // Each active row is the latest rotation of one sign-in; the family's first row says when that sign-in began.
  async execute(auth: AuthContext): Promise<SessionDto[]> {
    const active = await this.sessions.listActive(auth.userId);
    const roots = await this.sessions.findByIds([
      ...new Set(active.map((s) => s.familyId)),
    ]);
    const signedInAt = new Map(roots.map((root) => [root.id, root.createdAt]));

    return active.map((session) => ({
      id: session.id,
      deviceName: session.deviceName,
      deviceType: session.deviceType,
      ipAddress: session.ipAddress,
      signedInAt: (
        signedInAt.get(session.familyId) ?? session.createdAt
      ).toISOString(),
      lastActiveAt:
        session.id === session.familyId
          ? null
          : session.createdAt.toISOString(),
      current: session.id === auth.sessionId,
    }));
  }
}
