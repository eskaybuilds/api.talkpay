import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  Transaction,
  TransactionStatus,
  TransactionType,
} from '../entities/transaction.entity';

export interface NewTransaction {
  id: string;
  walletId: string;
  type: TransactionType;
  status: TransactionStatus;
  amountKobo: bigint;
  feeKobo?: bigint;
  journalEntryId: string | null;
  counterpartyWalletId?: string | null;
  reference: string;
  note?: string | null;
}

export interface TransactionCursor {
  createdAt: Date;
  id: string;
}

@Injectable()
export class TransactionsRepository {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
  ) {}

  async insert(
    data: NewTransaction,
    manager: EntityManager,
  ): Promise<Transaction> {
    const repo = manager.getRepository(Transaction);
    await repo.insert({
      ...data,
      amountKobo: data.amountKobo.toString(),
      feeKobo: (data.feeKobo ?? 0n).toString(),
      counterpartyWalletId: data.counterpartyWalletId ?? null,
      note: data.note ?? null,
    });
    return repo.findOneOrFail({
      where: { id: data.id },
      relations: { counterpartyWallet: { user: true } },
    });
  }

  // Keyset pagination: (created_at, id) < cursor walks the wallet's index backwards, so page 40 costs
  // the same as page 1 and rows inserted meanwhile never shift or repeat a page.
  page(
    walletId: string,
    options: {
      cursor?: TransactionCursor;
      type?: TransactionType;
      limit: number;
    },
  ): Promise<Transaction[]> {
    const query = this.transactions
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.counterpartyWallet', 'cw')
      .leftJoinAndSelect('cw.user', 'cu')
      .where('t.wallet_id = :walletId', { walletId })
      .orderBy('t.createdAt', 'DESC')
      .addOrderBy('t.id', 'DESC')
      // limit, not take: the joins are all to-one, so rows can't multiply and no two-step query is needed.
      .limit(options.limit);
    if (options.type) query.andWhere('t.type = :type', { type: options.type });
    if (options.cursor) {
      query.andWhere('(t.created_at, t.id) < (:cursorCreatedAt, :cursorId)', {
        cursorCreatedAt: options.cursor.createdAt,
        cursorId: options.cursor.id,
      });
    }
    return query.getMany();
  }
}
