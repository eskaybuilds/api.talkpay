import { Injectable } from '@nestjs/common';
import { RefreshDto } from '../dto/auth-requests.dto';
import { AuthTokensDto } from '../dto/auth-tokens.dto';
import { ClientContext } from '../interfaces/auth-context';
import { SessionService } from '../services/session.service';

@Injectable()
export class PerformRefreshSessionUsecase {
  constructor(private readonly sessions: SessionService) {}

  execute(dto: RefreshDto, client: ClientContext): Promise<AuthTokensDto> {
    return this.sessions.rotate(dto.refreshToken, client);
  }
}
