import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthContext } from '../auth/interfaces/auth-context';
import { ApiErrorDto } from '../common/errors/api-error';
import { ClaimHandleDto } from './dto/handle.dto';
import { WalletDto } from './dto/wallet.dto';
import { GetMyWalletUsecase } from './usecases/getMyWallet.usecase';
import { PerformClaimHandleUsecase } from './usecases/performClaimHandle.usecase';

@ApiTags('wallets')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@UseGuards(JwtAuthGuard)
@Controller({ path: 'wallets', version: '1' })
export class WalletsController {
  constructor(
    private readonly claimHandle: PerformClaimHandleUsecase,
    private readonly getMyWallet: GetMyWalletUsecase,
  ) {}

  @Post()
  @ApiCreatedResponse({
    type: WalletDto,
    description: 'Handle claimed; the wallet exists',
  })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'HANDLE_INVALID' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'HANDLE_TAKEN · WALLET_EXISTS',
  })
  createWallet(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: ClaimHandleDto,
  ): Promise<WalletDto> {
    return this.claimHandle.execute(auth, dto.handle);
  }

  @Get('me')
  @ApiOkResponse({ type: WalletDto })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'WALLET_NOT_FOUND: show "Choose your handle"',
  })
  getMine(@CurrentAuth() auth: AuthContext): Promise<WalletDto> {
    return this.getMyWallet.execute(auth);
  }
}
