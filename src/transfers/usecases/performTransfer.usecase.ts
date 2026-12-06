import { HttpStatus, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AuthContext } from '../../auth/interfaces/auth-context';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { IdempotencyDomain } from '../../common/idempotency/idempotency-key.entity';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { isValidIdempotencyKey } from '../../common/idempotency/idempotency.utils';
import { parsePositiveKobo } from '../../common/money/kobo';
import { JournalEntryKind } from '../../ledger/entities/journal-entry.entity';
import { LedgerDirection } from '../../ledger/entities/ledger-line.entity';
import { LedgerRepository } from '../../ledger/repositories/ledger.repository';
import { LedgerService } from '../../ledger/services/ledger.service';
import { TransactionDto } from '../../transactions/dto/transaction.dto';
import {
  TransactionStatus,
  TransactionType,
} from '../../transactions/entities/transaction.entity';
import {
  isTransactionReferenceClash,
  newTransactionReference,
} from '../../transactions/reference';
import { TransactionsRepository } from '../../transactions/repositories/transactions.repository';
import { toTransactionDto } from '../../transactions/usecases/transaction.mapper';
import { isValidHandle, normaliseHandle } from '../../wallets/handles';
import { WalletsRepository } from '../../wallets/repositories/wallets.repository';
import { CreateTransferDto } from '../dto/create-transfer.dto';

export const TRANSFER_MAX_KOBO = 10_000_000n; // ₦100,000.00, the test-mode limit decided 2026-12-05
const REFERENCE_ATTEMPTS = 3;

@Injectable()
export class PerformTransferUsecase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly wallets: WalletsRepository,
    private readonly ledgerAccounts: LedgerRepository,
    private readonly ledger: LedgerService,
    private readonly transactions: TransactionsRepository,
    private readonly idempotency: IdempotencyService,
  ) {}

  async execute(
    auth: AuthContext,
    idempotencyKey: unknown,
    dto: CreateTransferDto,
  ): Promise<TransactionDto> {
    // Stateless checks first: they need no key, so they never touch idempotency_keys.
    if (!isValidIdempotencyKey(idempotencyKey)) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ApiErrorCode.IDEMPOTENCY_KEY_INVALID,
        'Send an Idempotency-Key header of 8–64 letters, digits, - or _ (a UUID works), reused on every retry.',
      );
    }
    const amountKobo = parsePositiveKobo(dto.amountKobo);
    if (amountKobo === null) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ApiErrorCode.AMOUNT_INVALID,
        'amountKobo must be a whole, positive number of kobo as a string.',
      );
    }
    if (amountKobo > TRANSFER_MAX_KOBO) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ApiErrorCode.AMOUNT_ABOVE_LIMIT,
        'Single transfers are limited in test mode.',
        { maxKobo: TRANSFER_MAX_KOBO.toString() },
      );
    }
    const note = dto.note?.trim() || null;

    const sender = await this.wallets.findByUserId(auth.userId);
    if (!sender) {
      throw apiError(
        HttpStatus.NOT_FOUND,
        ApiErrorCode.WALLET_NOT_FOUND,
        'No wallet yet. Choose a handle first.',
      );
    }
    const handle = normaliseHandle(dto.recipientHandle);
    const recipient = isValidHandle(handle)
      ? await this.wallets.findByHandleWithOwner(handle)
      : null;
    if (!recipient) {
      throw apiError(
        HttpStatus.NOT_FOUND,
        ApiErrorCode.HANDLE_NOT_FOUND,
        'No one has that handle.',
      );
    }
    if (recipient.id === sender.id) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ApiErrorCode.SELF_TRANSFER,
        "That's your handle. You can't send to yourself.",
      );
    }
    const [senderAccount, recipientAccount] = await Promise.all([
      this.ledgerAccounts.findWalletAccount(sender.id),
      this.ledgerAccounts.findWalletAccount(recipient.id),
    ]);
    if (!senderAccount || !recipientAccount) {
      throw new Error('Wallet ledger account missing: run migrations');
    }

    const claim = await this.idempotency.claim(
      {
        userId: auth.userId,
        key: idempotencyKey,
        domain: IdempotencyDomain.TRANSFERS,
      },
      { recipientHandle: handle, amountKobo: amountKobo.toString(), note },
    );
    if (claim.kind === 'replay') return claim.responseBody as TransactionDto;

    try {
      for (let attempt = 1; ; attempt++) {
        try {
          return await this.dataSource.transaction(async (manager) => {
            await this.wallets.lockForUpdate(
              [sender.id, recipient.id],
              manager,
            );

            // Read only after the lock: any transfer that got there first has committed and is counted.
            const availableKobo = await this.ledger.balanceOf(
              senderAccount,
              manager,
            );
            if (availableKobo < amountKobo) {
              throw apiError(
                HttpStatus.BAD_REQUEST,
                ApiErrorCode.INSUFFICIENT_FUNDS,
                'Not enough money in the wallet for this transfer.',
                { availableKobo: availableKobo.toString() },
              );
            }

            const outId = randomUUID();
            const entry = await this.ledger.post(manager, {
              reference: `transfer:${outId}`,
              kind: JournalEntryKind.P2P_TRANSFER,
              lines: [
                {
                  accountId: senderAccount.id,
                  direction: LedgerDirection.DEBIT,
                  amountKobo,
                },
                {
                  accountId: recipientAccount.id,
                  direction: LedgerDirection.CREDIT,
                  amountKobo,
                },
              ],
            });
            const sent = await this.transactions.insert(
              {
                id: outId,
                walletId: sender.id,
                type: TransactionType.TRANSFER_OUT,
                status: TransactionStatus.SUCCEEDED,
                amountKobo,
                journalEntryId: entry.id,
                counterpartyWalletId: recipient.id,
                reference: newTransactionReference(),
                note,
              },
              manager,
            );
            await this.transactions.insert(
              {
                id: randomUUID(),
                walletId: recipient.id,
                type: TransactionType.TRANSFER_IN,
                status: TransactionStatus.SUCCEEDED,
                amountKobo,
                journalEntryId: entry.id,
                counterpartyWalletId: sender.id,
                reference: newTransactionReference(),
                note,
              },
              manager,
            );

            const response = toTransactionDto(sent);
            await this.idempotency.finish(
              claim.id,
              HttpStatus.CREATED,
              response,
              manager,
            );
            return response;
          });
        } catch (error) {
          if (
            attempt >= REFERENCE_ATTEMPTS ||
            !isTransactionReferenceClash(error)
          )
            throw error;
        }
      }
    } catch (error) {
      // Nothing committed, so the key is freed and a retry is judged afresh (e.g. after a top-up).
      await this.idempotency.release(claim.id);
      throw error;
    }
  }
}
