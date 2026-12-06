import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { AuthContext } from '../../auth/interfaces/auth-context';
import { LedgerService } from '../../ledger/services/ledger.service';
import { UsersRepository } from '../../users/repositories/users.repository';
import { WalletDto } from '../dto/wallet.dto';
import { isReservedHandle, isValidHandle, normaliseHandle } from '../handles';
import { WalletsRepository } from '../repositories/wallets.repository';
import { toWalletDto } from './wallet.mapper';

@Injectable()
export class PerformClaimHandleUsecase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly wallets: WalletsRepository,
    private readonly ledger: LedgerService,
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

    // One transaction: a wallet without its ledger account would be a wallet nobody can pay.
    const wallet = await this.dataSource.transaction(async (manager) => {
      const result = await this.wallets.create(auth.userId, handle, manager);
      if (!result.ok) {
        if (result.conflict === 'handle') throw this.handleTaken();
        throw apiError(
          HttpStatus.CONFLICT,
          ApiErrorCode.WALLET_EXISTS,
          'You already have a wallet.',
        );
      }
      await this.ledger.openWalletAccount(
        result.wallet.id,
        result.wallet.currency,
        manager,
      );
      return result.wallet;
    });

    const user = await this.users.findById(auth.userId);
    return toWalletDto(wallet, user?.displayName ?? '', 0n);
  }

  private handleTaken() {
    return apiError(
      HttpStatus.CONFLICT,
      ApiErrorCode.HANDLE_TAKEN,
      'That handle is taken.',
    );
  }
}
