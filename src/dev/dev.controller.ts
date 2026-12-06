import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthContext } from '../auth/interfaces/auth-context';
import { ApiErrorDto } from '../common/errors/api-error';
import { TransactionDto } from '../transactions/dto/transaction.dto';
import { SeedFundingDto } from './dto/seed-funding.dto';
import { PerformSeedFundingUsecase } from './usecases/performSeedFunding.usecase';

@ApiTags('dev')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@UseGuards(JwtAuthGuard)
@Controller({ path: 'dev', version: '1' })
export class DevController {
  constructor(private readonly seedFunding: PerformSeedFundingUsecase) {}

  @Post('seed-funding')
  @ApiOperation({
    summary:
      'Add test money to your own wallet (NODE_ENV local or test only; absent elsewhere)',
  })
  @ApiCreatedResponse({ type: TransactionDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'AMOUNT_INVALID · AMOUNT_ABOVE_LIMIT',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'WALLET_NOT_FOUND' })
  seed(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: SeedFundingDto,
  ): Promise<TransactionDto> {
    return this.seedFunding.execute(auth, dto.amountKobo);
  }
}
