import { Module } from '@nestjs/common';
import { ConditionalModule, ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from '@app/logger';
import {
  ConfigService,
  devToolsEnabledFor,
  EnvironmentKeys,
} from './common/config/config.service';
import { ConfigModule as CustomConfigModule } from './common/config/config.module';
import { validationSchema } from './common/config/validation';
import { AuthModule } from './auth/auth.module';
import { DevModule } from './dev/dev.module';
import { HealthModule } from './health/health.module';
import { LedgerModule } from './ledger/ledger.module';
import { TransactionsModule } from './transactions/transactions.module';
import { TransfersModule } from './transfers/transfers.module';
import { UsersModule } from './users/users.module';
import { WalletsModule } from './wallets/wallets.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validationSchema,
    }),
    CustomConfigModule,
    TypeOrmModule.forRootAsync({
      imports: [CustomConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        configService.getTypeOrmConfig(),
    }),
    LoggerModule,
    HealthModule,
    UsersModule,
    AuthModule,
    WalletsModule,
    LedgerModule,
    TransactionsModule,
    TransfersModule,
    // Waits for .env to load, then decides; in development or production the route never exists.
    ConditionalModule.registerWhen(DevModule, (env) =>
      devToolsEnabledFor(env[EnvironmentKeys.NODE_ENV]),
    ),
  ],
})
export class AppModule {}
