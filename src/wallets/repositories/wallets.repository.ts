import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, QueryFailedError, Repository } from 'typeorm';
import { Wallet } from '../entities/wallet.entity';

export type CreateWalletResult =
  { ok: true; wallet: Wallet } | { ok: false; conflict: 'handle' | 'user' };

const UNIQUE_VIOLATION = '23505';

@Injectable()
export class WalletsRepository {
  constructor(
    @InjectRepository(Wallet) private readonly wallets: Repository<Wallet>,
  ) {}

  findByUserId(userId: string): Promise<Wallet | null> {
    return this.wallets.findOneBy({ userId });
  }

  findByHandleWithOwner(handle: string): Promise<Wallet | null> {
    return this.wallets.findOne({
      where: { handle },
      relations: { user: true },
    });
  }

  // ORDER BY sorts before rows are locked, so every caller takes these locks in the same order and
  // two transfers between the same wallets (A→B, B→A) wait for each other instead of deadlocking.
  async lockForUpdate(ids: string[], manager: EntityManager): Promise<void> {
    await manager.query(
      `SELECT id FROM wallets WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [ids],
    );
  }

  async takenHandles(handles: string[]): Promise<Set<string>> {
    if (!handles.length) return new Set();
    const rows = await this.wallets.find({
      select: { handle: true },
      where: { handle: In(handles) },
    });
    return new Set(rows.map((row) => row.handle));
  }

  // The unique indexes are the real arbiter: two people claiming one handle at once can both pass a
  // "free?" check, but only one insert succeeds. The other is reported as a conflict, not a 500.
  // A conflict aborts the surrounding transaction, so the caller must throw rather than carry on.
  async create(
    userId: string,
    handle: string,
    manager: EntityManager,
  ): Promise<CreateWalletResult> {
    const wallets = manager.getRepository(Wallet);
    try {
      const wallet = await wallets.save(wallets.create({ userId, handle }));
      return { ok: true, wallet };
    } catch (error) {
      const driverError =
        error instanceof QueryFailedError
          ? (error.driverError as { code?: string; constraint?: string })
          : undefined;
      if (driverError?.code !== UNIQUE_VIOLATION) throw error;
      return {
        ok: false,
        conflict:
          driverError.constraint === 'UQ_wallets_handle' ? 'handle' : 'user',
      };
    }
  }
}
