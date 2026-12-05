import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { UsersRepository } from '../../users/repositories/users.repository';
import { VerifyEmailDto } from '../dto/auth-requests.dto';
import { AuthTokensDto } from '../dto/auth-tokens.dto';
import { ClientContext } from '../interfaces/auth-context';
import { SessionService } from '../services/session.service';
import { VerificationCodeService } from '../services/verification-code.service';

@Injectable()
export class PerformVerifyEmailUsecase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly users: UsersRepository,
    private readonly codes: VerificationCodeService,
    private readonly sessions: SessionService,
  ) {}

  // A verified code signs the user straight in, so the app goes from the code screen to choosing a handle.
  async execute(
    dto: VerifyEmailDto,
    client: ClientContext,
  ): Promise<AuthTokensDto> {
    const user = await this.users.findByEmail(dto.email);
    // Unknown email reads as an expired code: the response doesn't reveal which emails have accounts.
    if (!user)
      throw VerificationCodeService.toHttpError({
        ok: false,
        error: ApiErrorCode.CODE_EXPIRED,
      });
    if (user.emailVerifiedAt) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ApiErrorCode.EMAIL_ALREADY_VERIFIED,
        'This email is already verified. Log in instead.',
      );
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const check = await this.codes.check(user.id, dto.code, manager);
      if (!check.ok) return check;
      await this.users.update(
        user.id,
        { emailVerifiedAt: new Date() },
        manager,
      );
      return {
        ok: true as const,
        tokens: await this.sessions.issue(user.id, client, manager),
      };
    });

    if (!result.ok) throw VerificationCodeService.toHttpError(result);
    return result.tokens;
  }
}
