import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { UsersRepository } from '../../users/repositories/users.repository';
import { RegisterDto } from '../dto/auth-requests.dto';
import { RegistrationResponseDto } from '../dto/registration-response.dto';
import { PasswordService } from '../services/password.service';
import { VerificationCodeService } from '../services/verification-code.service';

@Injectable()
export class PerformRegistrationUsecase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly users: UsersRepository,
    private readonly passwords: PasswordService,
    private readonly codes: VerificationCodeService,
  ) {}

  async execute(dto: RegisterDto): Promise<RegistrationResponseDto> {
    const passwordHash = await this.passwords.hash(dto.password);

    const codeExpiresAt = await this.dataSource.transaction(async (manager) => {
      const existing = await this.users.findByEmail(dto.email, manager);
      if (existing?.emailVerifiedAt) {
        throw apiError(
          HttpStatus.CONFLICT,
          ApiErrorCode.EMAIL_IN_USE,
          'An account with this email already exists.',
        );
      }

      // An unverified account proves nothing about who owns the email, so signing up again takes it over.
      const user = existing
        ? (await this.users.update(
            existing.id,
            { passwordHash, displayName: dto.displayName },
            manager,
          ),
          existing)
        : await this.users.create(
            { email: dto.email, passwordHash, displayName: dto.displayName },
            manager,
          );

      return this.codes.issue(user.id, user.email, manager);
    });

    return { email: dto.email, codeExpiresAt: codeExpiresAt.toISOString() };
  }
}
