import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { ConfigService } from '../../common/config/config.service';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { AuthTokensDto } from '../dto/auth-tokens.dto';
import { AccessTokenPayload, ClientContext } from '../interfaces/auth-context';
import { AuthSessionsRepository } from '../repositories/auth-sessions.repository';
import {
  createRefreshToken,
  hashesMatch,
  parseRefreshToken,
  sha256Hex,
} from './secrets';

type RotationOutcome =
  | { kind: 'rotated'; tokens: AuthTokensDto }
  | { kind: 'invalid' }
  | { kind: 'reused' };

@Injectable()
export class SessionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly sessions: AuthSessionsRepository,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  // Starts a new family (a login) unless familyId is given (a rotation).
  async issue(
    userId: string,
    client: ClientContext,
    manager?: EntityManager,
    familyId?: string,
  ): Promise<AuthTokensDto> {
    const sessionId = randomUUID();
    const { token: refreshToken, secretHash } = createRefreshToken(sessionId);
    const refreshTokenExpiresAt = new Date(
      Date.now() + this.config.getRefreshTokenTtlDays() * 24 * 60 * 60 * 1000,
    );

    await this.sessions.create(
      {
        id: sessionId,
        userId,
        refreshTokenHash: secretHash,
        familyId: familyId ?? sessionId,
        deviceName: client.deviceName ?? null,
        deviceType: client.deviceType ?? null,
        ipAddress: client.ipAddress ?? null,
        userAgent: client.userAgent ?? null,
        expiresAt: refreshTokenExpiresAt,
      },
      manager,
    );

    const accessTokenExpiresIn = this.config.getJwtAccessTtlSeconds();
    const payload: AccessTokenPayload = { sub: userId, sid: sessionId };
    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: accessTokenExpiresIn,
    });

    return {
      accessToken,
      accessTokenExpiresIn,
      refreshToken,
      refreshTokenExpiresAt: refreshTokenExpiresAt.toISOString(),
      sessionId,
    };
  }

  async rotate(
    refreshToken: string,
    client: ClientContext,
  ): Promise<AuthTokensDto> {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) throw this.invalidRefreshToken();

    // The outcome is decided inside the transaction but thrown after it commits:
    // revoking a family on reuse must survive, and throwing inside would roll it back.
    const outcome = await this.dataSource.transaction(
      async (manager): Promise<RotationOutcome> => {
        const session = await this.sessions.findByIdForUpdate(
          parsed.sessionId,
          manager,
        );
        if (!session) return { kind: 'invalid' };

        const secretMatches = hashesMatch(
          session.refreshTokenHash,
          sha256Hex(parsed.secret),
        );
        // A wrong secret for a real session, or a token that was already rotated, means two parties hold this family.
        if (!secretMatches || session.replacedBySessionId) {
          await this.sessions.revokeFamily(
            session.familyId,
            session.id,
            manager,
          );
          return { kind: 'reused' };
        }
        if (session.revokedAt || session.expiresAt <= new Date())
          return { kind: 'invalid' };

        const tokens = await this.issue(
          session.userId,
          {
            ...client,
            deviceName: client.deviceName ?? session.deviceName,
            deviceType: client.deviceType ?? session.deviceType,
          },
          manager,
          session.familyId,
        );
        await this.sessions.markRotated(session.id, tokens.sessionId, manager);
        return { kind: 'rotated', tokens };
      },
    );

    if (outcome.kind === 'rotated') return outcome.tokens;
    if (outcome.kind === 'reused') {
      throw apiError(
        HttpStatus.UNAUTHORIZED,
        ApiErrorCode.REFRESH_TOKEN_REUSED,
        'This refresh token was already used. Every session from this sign-in has been signed out.',
      );
    }
    throw this.invalidRefreshToken();
  }

  private invalidRefreshToken() {
    return apiError(
      HttpStatus.UNAUTHORIZED,
      ApiErrorCode.INVALID_REFRESH_TOKEN,
      'Refresh token is invalid or expired.',
    );
  }
}
