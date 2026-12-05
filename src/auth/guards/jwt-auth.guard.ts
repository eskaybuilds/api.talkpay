import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { FastifyRequest } from 'fastify';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { AccessTokenPayload, AuthContext } from '../interfaces/auth-context';
import { AuthSessionsRepository } from '../repositories/auth-sessions.repository';

export type AuthenticatedRequest = FastifyRequest & { auth?: AuthContext };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly sessions: AuthSessionsRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw this.unauthenticated();

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw this.unauthenticated();
    }

    // A valid signature isn't enough: logout or "sign out other devices" revokes the session before the JWT expires.
    if (!(await this.sessions.findActive(payload.sid, payload.sub)))
      throw this.unauthenticated();

    request.auth = { userId: payload.sub, sessionId: payload.sid };
    return true;
  }

  private unauthenticated() {
    return apiError(
      HttpStatus.UNAUTHORIZED,
      ApiErrorCode.UNAUTHENTICATED,
      'Sign in again.',
    );
  }
}
