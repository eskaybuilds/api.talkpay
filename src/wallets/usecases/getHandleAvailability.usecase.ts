import { Injectable } from '@nestjs/common';
import { UsersRepository } from '../../users/repositories/users.repository';
import { AuthContext } from '../../auth/interfaces/auth-context';
import {
  HandleAvailabilityDto,
  HandleAvailabilityStatus,
} from '../dto/handle.dto';
import {
  handleSuggestionCandidates,
  isReservedHandle,
  isValidHandle,
  normaliseHandle,
} from '../handles';
import { WalletsRepository } from '../repositories/wallets.repository';

const MAX_SUGGESTIONS = 3;

@Injectable()
export class GetHandleAvailabilityUsecase {
  constructor(
    private readonly wallets: WalletsRepository,
    private readonly users: UsersRepository,
  ) {}

  async execute(
    auth: AuthContext,
    rawHandle: string,
  ): Promise<HandleAvailabilityDto> {
    const handle = normaliseHandle(rawHandle);
    if (!isValidHandle(handle))
      return {
        handle,
        status: HandleAvailabilityStatus.INVALID,
        suggestions: [],
      };

    const taken =
      isReservedHandle(handle) ||
      (await this.wallets.takenHandles([handle])).has(handle);
    if (!taken)
      return {
        handle,
        status: HandleAvailabilityStatus.AVAILABLE,
        suggestions: [],
      };

    // Suggestions are checked in one query, so every one shown is free right now (design: "pre-checked").
    const user = await this.users.findById(auth.userId);
    const candidates = handleSuggestionCandidates(
      handle,
      user?.displayName ?? handle,
    );
    const takenCandidates = await this.wallets.takenHandles(candidates);
    const suggestions = candidates
      .filter((c) => !takenCandidates.has(c))
      .slice(0, MAX_SUGGESTIONS);

    return { handle, status: HandleAvailabilityStatus.TAKEN, suggestions };
  }
}
