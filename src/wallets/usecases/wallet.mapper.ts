import { WalletDto } from '../dto/wallet.dto';
import { Wallet } from '../entities/wallet.entity';

export const toWalletDto = (
  wallet: Wallet,
  displayName: string,
): WalletDto => ({
  id: wallet.id,
  handle: wallet.handle,
  displayName,
  currency: wallet.currency,
  status: wallet.status,
  createdAt: wallet.createdAt.toISOString(),
});
