import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { LedgerModule } from '../ledger/ledger.module';
import { UsersModule } from '../users/users.module';
import { Wallet } from './entities/wallet.entity';
import { HandlesController } from './handles.controller';
import { WalletsRepository } from './repositories/wallets.repository';
import { GetHandleAvailabilityUsecase } from './usecases/getHandleAvailability.usecase';
import { GetHandleProfileUsecase } from './usecases/getHandleProfile.usecase';
import { GetMyWalletUsecase } from './usecases/getMyWallet.usecase';
import { PerformClaimHandleUsecase } from './usecases/performClaimHandle.usecase';
import { WalletsController } from './wallets.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Wallet]),
    AuthModule,
    UsersModule,
    LedgerModule,
  ],
  controllers: [WalletsController, HandlesController],
  providers: [
    WalletsRepository,
    GetHandleAvailabilityUsecase,
    GetHandleProfileUsecase,
    GetMyWalletUsecase,
    PerformClaimHandleUsecase,
  ],
  exports: [WalletsRepository],
})
export class WalletsModule {}
