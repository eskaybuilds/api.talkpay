import { HttpStatus, Injectable } from '@nestjs/common';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { AuthContext } from '../../auth/interfaces/auth-context';
import { UsersRepository } from '../../users/repositories/users.repository';
import { WalletDto } from '../dto/wallet.dto';
import { isReservedHandle, isValidHandle, normaliseHandle } from '../handles';
import { WalletsRepository } from '../repositories/wallets.repository';
import { toWalletDto } from './wallet.mapper';

@Injectable()
export class PerformClaimHandleUsecase {
  constructor(
    private readonly wallets: WalletsRepository,
    private readonly users: UsersRepository,
  ) {}

  async execute(auth: AuthContext, rawHandle: string): Promise<WalletDto> {
    const handle = normaliseHandle(rawHandle);
    if (!isValidHandle(handle)) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ApiErrorCode.HANDLE_INVALID,
        'Use 3–30 lowercase letters, numbers and single hyphens.',
      );
    }
    if (isReservedHandle(handle)) throw this.handleTaken();

    const result = await this.wallets.create(auth.userId, handle);
    if (!result.ok) {
      if (result.conflict === 'handle') throw this.handleTaken();
      throw apiError(
        HttpStatus.CONFLICT,
        ApiErrorCode.WALLET_EXISTS,
        'You already have a wallet.',
      );
    }

    const user = await this.users.findById(auth.userId);
    return toWalletDto(result.wallet, user?.displayName ?? '');
  }

  private handleTaken() {
    return apiError(
      HttpStatus.CONFLICT,
      ApiErrorCode.HANDLE_TAKEN,
      'That handle is taken.',
    );
  }
}
