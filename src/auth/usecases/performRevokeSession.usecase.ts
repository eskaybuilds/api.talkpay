import { HttpStatus, Injectable } from '@nestjs/common';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { AuthContext } from '../interfaces/auth-context';
import { AuthSessionsRepository } from '../repositories/auth-sessions.repository';

@Injectable()
export class PerformRevokeSessionUsecase {
  constructor(private readonly sessions: AuthSessionsRepository) {}

  async execute(auth: AuthContext, sessionId: string): Promise<void> {
    if (!(await this.sessions.revokeForUser(sessionId, auth.userId))) {
      throw apiError(
        HttpStatus.NOT_FOUND,
        ApiErrorCode.SESSION_NOT_FOUND,
        'Session not found.',
      );
    }
  }
}
