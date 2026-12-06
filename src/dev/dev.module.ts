import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { LedgerModule } from '../ledger/ledger.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { WalletsModule } from '../wallets/wallets.module';
import { DevController } from './dev.controller';
import { PerformSeedFundingUsecase } from './usecases/performSeedFunding.usecase';

// Registered only when devToolsEnabledFor(NODE_ENV) is true (see app.module.ts).
@Module({
  imports: [AuthModule, WalletsModule, LedgerModule, TransactionsModule],
  controllers: [DevController],
  providers: [PerformSeedFundingUsecase],
})
export class DevModule {}
