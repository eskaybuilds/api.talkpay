import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { IdempotencyModule } from '../common/idempotency/idempotency.module';
import { LedgerModule } from '../ledger/ledger.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { WalletsModule } from '../wallets/wallets.module';
import { TransfersController } from './transfers.controller';
import { PerformTransferUsecase } from './usecases/performTransfer.usecase';

@Module({
  imports: [
    AuthModule,
    WalletsModule,
    LedgerModule,
    TransactionsModule,
    IdempotencyModule,
  ],
  controllers: [TransfersController],
  providers: [PerformTransferUsecase],
})
export class TransfersModule {}
