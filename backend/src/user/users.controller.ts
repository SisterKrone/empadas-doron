import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  CurrentSession,
  ManagerOnly,
  type SessionIdentity,
} from '../auth/access';
import { ZodValidationPipe } from '../zod-validation.pipe';
import {
  createUserSchema,
  updateUserRoleSchema,
  userIdParamSchema,
  type CreateUserDto,
  type UpdateUserRoleDto,
  type UserIdParamDto,
} from './dto/user.dto';
import { UsersService } from './users.service';
import type { User, UserWithTemporaryPassword } from './user';

@ManagerOnly()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(): Promise<User[]> {
    return this.users.list();
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(
    @Body(new ZodValidationPipe(createUserSchema)) dto: CreateUserDto,
    @CurrentSession() actor: SessionIdentity,
  ): Promise<UserWithTemporaryPassword> {
    return this.users.create(dto, actor);
  }

  @Patch(':userId')
  updateRole(
    @Param(new ZodValidationPipe(userIdParamSchema)) params: UserIdParamDto,
    @Body(new ZodValidationPipe(updateUserRoleSchema)) dto: UpdateUserRoleDto,
    @CurrentSession() actor: SessionIdentity,
  ): Promise<User> {
    return this.users.updateRole(params.userId, dto, actor);
  }

  @Patch(':userId/deactivate')
  deactivate(
    @Param(new ZodValidationPipe(userIdParamSchema)) params: UserIdParamDto,
    @CurrentSession() actor: SessionIdentity,
  ): Promise<User> {
    return this.users.deactivate(params.userId, actor);
  }

  @Patch(':userId/reactivate')
  reactivate(
    @Param(new ZodValidationPipe(userIdParamSchema)) params: UserIdParamDto,
    @CurrentSession() actor: SessionIdentity,
  ): Promise<User> {
    return this.users.reactivate(params.userId, actor);
  }

  @Post(':userId/reset-password')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  resetPassword(
    @Param(new ZodValidationPipe(userIdParamSchema)) params: UserIdParamDto,
    @CurrentSession() actor: SessionIdentity,
  ): Promise<UserWithTemporaryPassword> {
    return this.users.resetPassword(params.userId, actor);
  }
}
