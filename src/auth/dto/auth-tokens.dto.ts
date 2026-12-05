import { ApiProperty } from '@nestjs/swagger';

export class AuthTokensDto {
  @ApiProperty({
    description: 'Short-lived JWT for the Authorization: Bearer header',
  })
  accessToken: string;

  @ApiProperty({
    example: 900,
    description: 'Seconds until the access token expires',
  })
  accessTokenExpiresIn: number;

  @ApiProperty({
    description:
      'Opaque; send to /v1/auth/refresh. Each use returns a new one and invalidates this one',
  })
  refreshToken: string;

  @ApiProperty({ format: 'date-time' })
  refreshTokenExpiresAt: string;

  @ApiProperty({ format: 'uuid' })
  sessionId: string;
}
