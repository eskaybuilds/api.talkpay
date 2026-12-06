import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { WalletsModule } from '../wallets/wallets.module';
import { Transaction } from './entities/transaction.entity';
import { TransactionsRepository } from './repositories/transactions.repository';
import { TransactionsController } from './transactions.controller';
import { GetTransactionsUsecase } from './usecases/getTransactions.usecase';

@Module({
  imports: [TypeOrmModule.forFeature([Transaction]), AuthModule, WalletsModule],
  controllers: [TransactionsController],
  providers: [TransactionsRepository, GetTransactionsUsecase],
  exports: [TransactionsRepository],
})
export class TransactionsModule {}
