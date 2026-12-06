import { WalletDto } from '../dto/wallet.dto';
import { Wallet } from '../entities/wallet.entity';

export const toWalletDto = (
  wallet: Wallet,
  displayName: string,
  balanceKobo: bigint,
): WalletDto => ({
  id: wallet.id,
  handle: wallet.handle,
  displayName,
  currency: wallet.currency,
  status: wallet.status,
  balanceKobo: balanceKobo.toString(),
  createdAt: wallet.createdAt.toISOString(),
});
