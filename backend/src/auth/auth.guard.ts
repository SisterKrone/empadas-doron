import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import type { User } from '../user/user';
import {
  ALLOW_PASSWORD_CHANGE,
  MANAGER_ACCESS,
  PUBLIC_ACCESS,
  assertExpectedUser,
  type AuthenticatedRequest,
} from './access';
import { AuthService } from './auth.service';
import { hashSessionToken, sessionToken } from './session';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request: AuthenticatedRequest = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();
    const response: Response = context.switchToHttp().getResponse<Response>();
    response.setHeader('Cache-Control', 'no-store');

    if (this.enabled(context, PUBLIC_ACCESS)) {
      this.requireRequestHeader(request);
      return true;
    }

    const token: string | null = sessionToken(request);
    const user: User | null = token
      ? await this.auth.authenticate(token)
      : null;
    if (!user || !token)
      throw new UnauthorizedException('Acesso não autenticado.');
    assertExpectedUser(request.get('X-Doron-User-Id'), user);
    request.user = user;
    request.sessionIdentity = {
      userId: user.id,
      username: user.username,
      tokenHash: hashSessionToken(token),
    };

    this.requireRequestHeader(request);
    if (
      user.mustChangePassword &&
      !this.enabled(context, ALLOW_PASSWORD_CHANGE)
    ) {
      throw new ForbiddenException({
        message: 'Altere a senha temporária antes de continuar.',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }
    if (this.enabled(context, MANAGER_ACCESS) && user.role !== 'manager') {
      throw new ForbiddenException('Esta operação é exclusiva da Gerência.');
    }
    return true;
  }

  private enabled(context: ExecutionContext, key: string): boolean {
    return (
      this.reflector.getAllAndOverride<boolean>(key, [
        context.getHandler(),
        context.getClass(),
      ]) === true
    );
  }

  private requireRequestHeader(request: AuthenticatedRequest): void {
    const safeMethod: boolean = ['GET', 'HEAD', 'OPTIONS'].includes(
      request.method,
    );
    if (!safeMethod && request.headers['x-doron-request'] !== '1') {
      throw new ForbiddenException(
        'Cabeçalho de segurança X-Doron-Request obrigatório.',
      );
    }
  }
}
