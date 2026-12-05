import { Injectable } from '@nestjs/common';
import { UsersRepository } from '../../users/repositories/users.repository';
import { ResendCodeDto } from '../dto/auth-requests.dto';
import { VerificationCodeService } from '../services/verification-code.service';

@Injectable()
export class PerformResendCodeUsecase {
  constructor(
    private readonly users: UsersRepository,
    private readonly codes: VerificationCodeService,
  ) {}

  // Always succeeds from the caller's view, so it can't be used to probe which emails have accounts.
  async execute(dto: ResendCodeDto): Promise<void> {
    const user = await this.users.findByEmail(dto.email);
    if (!user || user.emailVerifiedAt) return;
    await this.codes.issue(user.id, user.email);
  }
}
