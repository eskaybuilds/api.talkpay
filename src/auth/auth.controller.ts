import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error';
import { ClientContext, AuthContext } from './interfaces/auth-context';
import { CurrentAuth } from './decorators/current-auth.decorator';
import { RequestClient } from './decorators/client-context.decorator';
import {
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResendCodeDto,
  VerifyEmailDto,
} from './dto/auth-requests.dto';
import { AuthTokensDto } from './dto/auth-tokens.dto';
import { RegistrationResponseDto } from './dto/registration-response.dto';
import { SessionDto } from './dto/session.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { GetSessionsUsecase } from './usecases/getSessions.usecase';
import { PerformLoginUsecase } from './usecases/performLogin.usecase';
import { PerformLogoutUsecase } from './usecases/performLogout.usecase';
import { PerformRefreshSessionUsecase } from './usecases/performRefreshSession.usecase';
import { PerformRegistrationUsecase } from './usecases/performRegistration.usecase';
import { PerformResendCodeUsecase } from './usecases/performResendCode.usecase';
import { PerformRevokeOtherSessionsUsecase } from './usecases/performRevokeOtherSessions.usecase';
import { PerformRevokeSessionUsecase } from './usecases/performRevokeSession.usecase';
import { PerformVerifyEmailUsecase } from './usecases/performVerifyEmail.usecase';

const withDevice = (
  client: ClientContext,
  body: { deviceName?: string; deviceType?: string },
): ClientContext => ({
  ...client,
  deviceName: body.deviceName ?? null,
  deviceType: body.deviceType ?? null,
});

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly register: PerformRegistrationUsecase,
    private readonly verifyEmail: PerformVerifyEmailUsecase,
    private readonly resendCode: PerformResendCodeUsecase,
    private readonly login: PerformLoginUsecase,
    private readonly refresh: PerformRefreshSessionUsecase,
    private readonly logout: PerformLogoutUsecase,
    private readonly getSessions: GetSessionsUsecase,
    private readonly revokeSession: PerformRevokeSessionUsecase,
    private readonly revokeOtherSessions: PerformRevokeOtherSessionsUsecase,
  ) {}

  @Post('register')
  @ApiCreatedResponse({
    type: RegistrationResponseDto,
    description: 'A 6-digit code was emailed',
  })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'EMAIL_IN_USE' })
  postRegister(@Body() dto: RegisterDto): Promise<RegistrationResponseDto> {
    return this.register.execute(dto);
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AuthTokensDto, description: 'Verified and signed in' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'CODE_INVALID · CODE_EXPIRED · CODE_ATTEMPTS_EXCEEDED · EMAIL_ALREADY_VERIFIED',
  })
  postVerifyEmail(
    @Body() dto: VerifyEmailDto,
    @RequestClient() client: ClientContext,
  ): Promise<AuthTokensDto> {
    return this.verifyEmail.execute(dto, withDevice(client, dto));
  }

  @Post('resend-code')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'Always 204, whether or not the email has an account',
  })
  postResendCode(@Body() dto: ResendCodeDto): Promise<void> {
    return this.resendCode.execute(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AuthTokensDto })
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description: 'INVALID_CREDENTIALS',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'EMAIL_NOT_VERIFIED',
  })
  postLogin(
    @Body() dto: LoginDto,
    @RequestClient() client: ClientContext,
  ): Promise<AuthTokensDto> {
    return this.login.execute(dto, withDevice(client, dto));
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: AuthTokensDto,
    description: 'A new token pair; the old refresh token stops working',
  })
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description:
      'INVALID_REFRESH_TOKEN · REFRESH_TOKEN_REUSED (whole sign-in revoked)',
  })
  postRefresh(
    @Body() dto: RefreshDto,
    @RequestClient() client: ClientContext,
  ): Promise<AuthTokensDto> {
    return this.refresh.execute(dto, withDevice(client, dto));
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description: 'UNAUTHENTICATED',
  })
  postLogout(@CurrentAuth() auth: AuthContext): Promise<void> {
    return this.logout.execute(auth);
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: SessionDto, isArray: true })
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description: 'UNAUTHENTICATED',
  })
  listSessions(@CurrentAuth() auth: AuthContext): Promise<SessionDto[]> {
    return this.getSessions.execute(auth);
  }

  @Delete('sessions/:sessionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'SESSION_NOT_FOUND' })
  deleteSession(
    @CurrentAuth() auth: AuthContext,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ): Promise<void> {
    return this.revokeSession.execute(auth, sessionId);
  }

  @Post('sessions/revoke-others')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'Every other active session is signed out',
  })
  postRevokeOthers(@CurrentAuth() auth: AuthContext): Promise<void> {
    return this.revokeOtherSessions.execute(auth);
  }
}
