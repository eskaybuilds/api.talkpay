import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthContext } from '../auth/interfaces/auth-context';
import { ApiErrorDto } from '../common/errors/api-error';
import {
  HandleAvailabilityDto,
  HandleProfileDto,
  HandleQueryDto,
} from './dto/handle.dto';
import { GetHandleAvailabilityUsecase } from './usecases/getHandleAvailability.usecase';
import { GetHandleProfileUsecase } from './usecases/getHandleProfile.usecase';

// Signed-in only, so handles can't be enumerated anonymously.
@ApiTags('handles')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@UseGuards(JwtAuthGuard)
@Controller({ path: 'handles', version: '1' })
export class HandlesController {
  constructor(
    private readonly availability: GetHandleAvailabilityUsecase,
    private readonly profile: GetHandleProfileUsecase,
  ) {}

  // Declared before :handle so "availability" isn't read as a handle.
  @Get('availability')
  @ApiOkResponse({
    type: HandleAvailabilityDto,
    description: 'available · taken (with free suggestions) · invalid',
  })
  checkAvailability(
    @CurrentAuth() auth: AuthContext,
    @Query() query: HandleQueryDto,
  ): Promise<HandleAvailabilityDto> {
    return this.availability.execute(auth, query.handle);
  }

  @Get(':handle')
  @ApiOkResponse({
    type: HandleProfileDto,
    description: 'Who a payment to this handle would reach',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'HANDLE_NOT_FOUND' })
  lookUp(@Param('handle') handle: string): Promise<HandleProfileDto> {
    return this.profile.execute(handle);
  }
}
