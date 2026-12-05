import { Injectable } from '@nestjs/common';
import { AuthContext } from '../interfaces/auth-context';
import { AuthSessionsRepository } from '../repositories/auth-sessions.repository';

@Injectable()
export class PerformRevokeOtherSessionsUsecase {
  constructor(private readonly sessions: AuthSessionsRepository) {}

  async execute(auth: AuthContext): Promise<void> {
    await this.sessions.revokeAllOthersForUser(auth.userId, auth.sessionId);
  }
}
