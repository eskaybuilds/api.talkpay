import { HttpStatus, Injectable } from '@nestjs/common';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import { HandleProfileDto } from '../dto/handle.dto';
import { isValidHandle, normaliseHandle } from '../handles';
import { WalletsRepository } from '../repositories/wallets.repository';

@Injectable()
export class GetHandleProfileUsecase {
  constructor(private readonly wallets: WalletsRepository) {}

  // Only the display name leaves: no wallet id, user id or email, so a lookup can't be used to profile someone.
  async execute(rawHandle: string): Promise<HandleProfileDto> {
    const handle = normaliseHandle(rawHandle);
    const wallet = isValidHandle(handle)
      ? await this.wallets.findByHandleWithOwner(handle)
      : null;
    if (!wallet?.user)
      throw apiError(
        HttpStatus.NOT_FOUND,
        ApiErrorCode.HANDLE_NOT_FOUND,
        'No one has that handle.',
      );
    return { handle: wallet.handle, displayName: wallet.user.displayName };
  }
}
