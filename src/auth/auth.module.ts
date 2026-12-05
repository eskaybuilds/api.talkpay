import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from '@app/logger';
import { ConfigModule } from '../common/config/config.module';
import { ConfigService } from '../common/config/config.service';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthSession } from './entities/auth-session.entity';
import { EmailVerificationCode } from './entities/email-verification-code.entity';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { AuthSessionsRepository } from './repositories/auth-sessions.repository';
import { EmailVerificationCodesRepository } from './repositories/email-verification-codes.repository';
import { EMAIL_SENDER, LoggingEmailSender } from './services/email-sender';
import { PasswordService } from './services/password.service';
import { SessionService } from './services/session.service';
import { VerificationCodeService } from './services/verification-code.service';
import { GetSessionsUsecase } from './usecases/getSessions.usecase';
import { PerformLoginUsecase } from './usecases/performLogin.usecase';
import { PerformLogoutUsecase } from './usecases/performLogout.usecase';
import { PerformRefreshSessionUsecase } from './usecases/performRefreshSession.usecase';
import { PerformRegistrationUsecase } from './usecases/performRegistration.usecase';
import { PerformResendCodeUsecase } from './usecases/performResendCode.usecase';
import { PerformRevokeOtherSessionsUsecase } from './usecases/performRevokeOtherSessions.usecase';
import { PerformRevokeSessionUsecase } from './usecases/performRevokeSession.usecase';
import { PerformVerifyEmailUsecase } from './usecases/performVerifyEmail.usecase';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuthSession, EmailVerificationCode]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getJwtSecret(),
      }),
    }),
    ConfigModule,
    LoggerModule,
    UsersModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthSessionsRepository,
    EmailVerificationCodesRepository,
    PasswordService,
    SessionService,
    VerificationCodeService,
    { provide: EMAIL_SENDER, useClass: LoggingEmailSender },
    JwtAuthGuard,
    PerformRegistrationUsecase,
    PerformVerifyEmailUsecase,
    PerformResendCodeUsecase,
    PerformLoginUsecase,
    PerformRefreshSessionUsecase,
    PerformLogoutUsecase,
    GetSessionsUsecase,
    PerformRevokeSessionUsecase,
    PerformRevokeOtherSessionsUsecase,
  ],
  exports: [JwtAuthGuard, AuthSessionsRepository, JwtModule],
})
export class AuthModule {}
