import { HttpStatus, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, QueryFailedError } from 'typeorm';
import { AuthContext } from '../../auth/interfaces/auth-context';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { parsePositiveKobo } from '../../common/money/kobo';
import { JournalEntryKind } from '../../ledger/entities/journal-entry.entity';
import { SystemAccountCode } from '../../ledger/entities/ledger-account.entity';
import { LedgerDirection } from '../../ledger/entities/ledger-line.entity';
import { LedgerRepository } from '../../ledger/repositories/ledger.repository';
import { LedgerService } from '../../ledger/services/ledger.service';
import { TransactionDto } from '../../transactions/dto/transaction.dto';
import {
  TransactionStatus,
  TransactionType,
} from '../../transactions/entities/transaction.entity';
import { newTransactionReference } from '../../transactions/reference';
import { TransactionsRepository } from '../../transactions/repositories/transactions.repository';
import { toTransactionDto } from '../../transactions/usecases/transaction.mapper';
import { WalletsRepository } from '../../wallets/repositories/wallets.repository';

export const SEED_FUNDING_MAX_KOBO = 100_000_000n; // ₦1,000,000.00
const REFERENCE_ATTEMPTS = 3;

@Injectable()
export class PerformSeedFundingUsecase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly wallets: WalletsRepository,
    private readonly ledgerAccounts: LedgerRepository,
    private readonly ledger: LedgerService,
    private readonly transactions: TransactionsRepository,
  ) {}

  async execute(auth: AuthContext, rawAmount: string): Promise<TransactionDto> {
    const amountKobo = parsePositiveKobo(rawAmount);
    if (amountKobo === null) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ApiErrorCode.AMOUNT_INVALID,
        'amountKobo must be a whole, positive number of kobo as a string.',
      );
    }
    if (amountKobo > SEED_FUNDING_MAX_KOBO) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ApiErrorCode.AMOUNT_ABOVE_LIMIT,
        'Seed funding is capped per call.',
        { maxKobo: SEED_FUNDING_MAX_KOBO.toString() },
      );
    }

    const wallet = await this.wallets.findByUserId(auth.userId);
    if (!wallet) {
      throw apiError(
        HttpStatus.NOT_FOUND,
        ApiErrorCode.WALLET_NOT_FOUND,
        'No wallet yet. Choose a handle first.',
      );
    }
    const [walletAccount, seedAccount] = await Promise.all([
      this.ledgerAccounts.findWalletAccount(wallet.id),
      this.ledgerAccounts.findSystemAccount(SystemAccountCode.SEED_FUNDING),
    ]);
    if (!walletAccount || !seedAccount) {
      throw new Error('Ledger accounts missing: run migrations');
    }

    // A reference clash aborts the Postgres transaction, so a retry has to start a fresh one.
    for (let attempt = 1; ; attempt++) {
      try {
        const transaction = await this.dataSource.transaction(
          async (manager) => {
            const id = randomUUID();
            const entry = await this.ledger.post(manager, {
              reference: `seed:${id}`,
              kind: JournalEntryKind.SEED_FUNDING,
              lines: [
                {
                  accountId: seedAccount.id,
                  direction: LedgerDirection.DEBIT,
                  amountKobo,
                },
                {
                  accountId: walletAccount.id,
                  direction: LedgerDirection.CREDIT,
                  amountKobo,
                },
              ],
            });
            return this.transactions.insert(
              {
                id,
                walletId: wallet.id,
                type: TransactionType.FUNDING,
                status: TransactionStatus.SUCCEEDED,
                amountKobo,
                journalEntryId: entry.id,
                reference: newTransactionReference(),
              },
              manager,
            );
          },
        );
        return toTransactionDto(transaction);
      } catch (error) {
        if (attempt >= REFERENCE_ATTEMPTS || !isReferenceClash(error))
          throw error;
      }
    }
  }
}

function isReferenceClash(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as {
    code?: string;
    constraint?: string;
  };
  return (
    driverError.code === '23505' &&
    driverError.constraint === 'UQ_transactions_reference'
  );
}
