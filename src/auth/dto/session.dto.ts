import { ApiProperty } from '@nestjs/swagger';

export class SessionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: String, nullable: true, example: "Ada's iPhone" })
  deviceName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'ios' })
  deviceType: string | null;

  @ApiProperty({ type: String, nullable: true })
  ipAddress: string | null;

  @ApiProperty({ format: 'date-time' })
  signedInAt: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Last refresh of this sign-in',
  })
  lastActiveAt: string | null;

  @ApiProperty({ description: 'True for the session making this request' })
  current: boolean;
}
