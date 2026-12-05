import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthContext } from '../interfaces/auth-context';
import { AuthenticatedRequest } from '../guards/jwt-auth.guard';

// Only valid behind JwtAuthGuard, which is what sets request.auth.
export const CurrentAuth = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContext => {
    const auth = context.switchToHttp().getRequest<AuthenticatedRequest>().auth;
    if (!auth)
      throw new Error('CurrentAuth used on a route without JwtAuthGuard');
    return auth;
  },
);
