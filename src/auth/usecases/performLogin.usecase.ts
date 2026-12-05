import { HttpStatus, Injectable } from '@nestjs/common';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { UsersRepository } from '../../users/repositories/users.repository';
import { LoginDto } from '../dto/auth-requests.dto';
import { AuthTokensDto } from '../dto/auth-tokens.dto';
import { ClientContext } from '../interfaces/auth-context';
import { PasswordService } from '../services/password.service';
import { SessionService } from '../services/session.service';

@Injectable()
export class PerformLoginUsecase {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
  ) {}

  async execute(dto: LoginDto, client: ClientContext): Promise<AuthTokensDto> {
    const user = await this.users.findByEmail(dto.email);
    if (!user) {
      await this.passwords.burnVerification(dto.password);
      throw this.invalidCredentials();
    }
    if (!(await this.passwords.verify(user.passwordHash, dto.password)))
      throw this.invalidCredentials();

    // Checked after the password, so only the account's owner learns it still needs verifying.
    if (!user.emailVerifiedAt) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        ApiErrorCode.EMAIL_NOT_VERIFIED,
        'Verify your email before logging in.',
      );
    }
    return this.sessions.issue(user.id, client);
  }

  private invalidCredentials() {
    return apiError(
      HttpStatus.UNAUTHORIZED,
      ApiErrorCode.INVALID_CREDENTIALS,
      'Email or password is incorrect.',
    );
  }
}
