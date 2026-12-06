import { HttpStatus, Injectable } from '@nestjs/common';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { AuthContext } from '../../auth/interfaces/auth-context';
import { LedgerRepository } from '../../ledger/repositories/ledger.repository';
import { LedgerService } from '../../ledger/services/ledger.service';
import { UsersRepository } from '../../users/repositories/users.repository';
import { WalletDto } from '../dto/wallet.dto';
import { WalletsRepository } from '../repositories/wallets.repository';
import { toWalletDto } from './wallet.mapper';

@Injectable()
export class GetMyWalletUsecase {
  constructor(
    private readonly wallets: WalletsRepository,
    private readonly ledgerAccounts: LedgerRepository,
    private readonly ledger: LedgerService,
    private readonly users: UsersRepository,
  ) {}

  // WALLET_NOT_FOUND is the app's cue to show "Choose your handle".
  async execute(auth: AuthContext): Promise<WalletDto> {
    const wallet = await this.wallets.findByUserId(auth.userId);
    if (!wallet)
      throw apiError(
        HttpStatus.NOT_FOUND,
        ApiErrorCode.WALLET_NOT_FOUND,
        'No wallet yet. Choose a handle first.',
      );
    const account = await this.ledgerAccounts.findWalletAccount(wallet.id);
    if (!account) {
      throw new Error(`Wallet ${wallet.id} has no ledger account`);
    }
    const [balanceKobo, user] = await Promise.all([
      this.ledger.balanceOf(account),
      this.users.findById(auth.userId),
    ]);
    return toWalletDto(wallet, user?.displayName ?? '', balanceKobo);
  }
}
