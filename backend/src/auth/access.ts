import {
  createParamDecorator,
  SetMetadata,
  UnauthorizedException,
  type CustomDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import type { User } from '../user/user';

export interface AuthenticatedRequest extends Request {
  user?: User;
  sessionIdentity?: SessionIdentity;
}

export interface SessionIdentity {
  userId: number;
  username: string;
  tokenHash: string;
}

export function assertExpectedUser(
  expectedUserId: string | undefined,
  user: User,
): void {
  if (expectedUserId !== undefined && expectedUserId !== String(user.id)) {
    throw new UnauthorizedException({
      message: 'A conta ativa mudou. Entre novamente para continuar.',
      code: 'SESSION_CHANGED',
    });
  }
}

export const PUBLIC_ACCESS: string = 'doron:public-access';
export const MANAGER_ACCESS: string = 'doron:manager-access';
export const ALLOW_PASSWORD_CHANGE: string = 'doron:allow-password-change';

export function Public(): CustomDecorator<string> {
  return SetMetadata(PUBLIC_ACCESS, true);
}

export function ManagerOnly(): CustomDecorator<string> {
  return SetMetadata(MANAGER_ACCESS, true);
}

export function AllowPasswordChange(): CustomDecorator<string> {
  return SetMetadata(ALLOW_PASSWORD_CHANGE, true);
}

export const CurrentUser: () => ParameterDecorator = createParamDecorator<
  void,
  User
>((_data: void, context: ExecutionContext): User => {
  const request: AuthenticatedRequest = context
    .switchToHttp()
    .getRequest<AuthenticatedRequest>();
  if (!request.user) throw new UnauthorizedException('Acesso não autenticado.');
  return request.user;
});

export const CurrentSession: () => ParameterDecorator = createParamDecorator<
  void,
  SessionIdentity
>((_data: void, context: ExecutionContext): SessionIdentity => {
  const request: AuthenticatedRequest = context
    .switchToHttp()
    .getRequest<AuthenticatedRequest>();
  if (!request.sessionIdentity)
    throw new UnauthorizedException('Acesso não autenticado.');
  return request.sessionIdentity;
});
