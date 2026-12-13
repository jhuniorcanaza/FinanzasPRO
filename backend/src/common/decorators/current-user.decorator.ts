import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UserProfile } from '@prisma/client';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserProfile['role'];
  timezone: string;
  profile: UserProfile;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
