import { HttpStatus, Injectable } from '@nestjs/common';
import { AuthContext } from '../../auth/interfaces/auth-context';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { WalletsRepository } from '../../wallets/repositories/wallets.repository';
import { decodeCursor, encodeCursor } from '../cursor';
import {
  ListTransactionsQueryDto,
  TRANSACTIONS_PAGE_SIZE,
} from '../dto/list-transactions.dto';
import { TransactionPageDto } from '../dto/transaction.dto';
import { TransactionsRepository } from '../repositories/transactions.repository';
import { toTransactionDto } from './transaction.mapper';

@Injectable()
export class GetTransactionsUsecase {
  constructor(
    private readonly wallets: WalletsRepository,
    private readonly transactions: TransactionsRepository,
  ) {}

  // Scoped to the caller's own wallet in the query itself; nobody else's rows can be asked for.
  async execute(
    auth: AuthContext,
    query: ListTransactionsQueryDto,
  ): Promise<TransactionPageDto> {
    const wallet = await this.wallets.findByUserId(auth.userId);
    if (!wallet) {
      throw apiError(
        HttpStatus.NOT_FOUND,
        ApiErrorCode.WALLET_NOT_FOUND,
        'No wallet yet. Choose a handle first.',
      );
    }

    const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
    if (cursor === null) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ApiErrorCode.CURSOR_INVALID,
        'Unknown cursor.',
      );
    }

    const limit = query.limit ?? TRANSACTIONS_PAGE_SIZE;
    // One extra row tells us whether another page exists without a COUNT.
    const rows = await this.transactions.page(wallet.id, {
      cursor,
      type: query.type,
      limit: limit + 1,
    });
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];
    return {
      items: items.map(toTransactionDto),
      nextCursor: rows.length > limit && last ? encodeCursor(last) : null,
    };
  }
}
