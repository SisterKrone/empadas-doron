import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { User } from '../user/user';
import { ZodValidationPipe } from '../zod-validation.pipe';
import {
  AllowPasswordChange,
  CurrentSession,
  CurrentUser,
  Public,
  type SessionIdentity,
} from './access';
import { AuthService, type SessionResult } from './auth.service';
import {
  changePasswordSchema,
  type ChangePasswordDto,
} from './dto/change-password.dto';
import { loginSchema, type LoginDto } from './dto/login.dto';
import { clearSessionCookie, sessionToken, setSessionCookie } from './session';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<User> {
    const ip: string = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    const result: SessionResult = await this.auth.login(
      dto,
      ip,
      sessionToken(request),
    );
    setSessionCookie(response, result.token);
    return result.user;
  }

  @AllowPasswordChange()
  @Get('me')
  me(@CurrentUser() user: User): User {
    return user;
  }

  @AllowPasswordChange()
  @Post('change-password')
  @HttpCode(200)
  async changePassword(
    @CurrentSession() session: SessionIdentity,
    @Body(new ZodValidationPipe(changePasswordSchema)) dto: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<User> {
    const result: SessionResult = await this.auth.changePassword(session, dto);
    setSessionCookie(response, result.token);
    return result.user;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(
      sessionToken(request),
      request.get('X-Doron-User-Id'),
    );
    clearSessionCookie(response);
  }
}
