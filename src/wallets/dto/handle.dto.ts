import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';

export enum HandleAvailabilityStatus {
  AVAILABLE = 'available',
  TAKEN = 'taken',
  INVALID = 'invalid',
}

// Loose on purpose: the endpoint itself answers "invalid", so the screen can show the design's Invalid state.
export class HandleQueryDto {
  @ApiProperty({
    example: 'ada-okafor',
    description: 'With or without the @; capitals are lowercased',
  })
  @IsString()
  @MaxLength(64)
  handle: string;
}

export class ClaimHandleDto extends HandleQueryDto {}

export class HandleAvailabilityDto {
  @ApiProperty({
    example: 'ada',
    description: 'The normalised handle that was checked',
  })
  handle: string;

  @ApiProperty({
    enum: HandleAvailabilityStatus,
    enumName: 'HandleAvailabilityStatus',
  })
  status: HandleAvailabilityStatus;

  @ApiProperty({
    type: [String],
    example: ['ada-okafor-ng', 'adaokafor', 'ada-o'],
    description:
      'Up to 3 handles already checked as free; empty unless status is taken',
  })
  suggestions: string[];
}

export class HandleProfileDto {
  @ApiProperty({ example: 'tomi-stores' })
  handle: string;

  @ApiProperty({
    example: 'Tomi Stores',
    description: 'What a payer sees before sending; nothing else is revealed',
  })
  displayName: string;
}
