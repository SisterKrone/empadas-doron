import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { AuthenticatedRequest, SessionIdentity } from '../src/auth/access';
import type { User, UserWithTemporaryPassword } from '../src/user/user';
import { UsersService } from '../src/user/users.service';

export const fixtureUser: User = {
  id: 1,
  username: 'responsavel-teste',
  role: 'manager',
  active: true,
  mustChangePassword: false,
};

export const fixtureSession: SessionIdentity = {
  userId: fixtureUser.id,
  username: fixtureUser.username,
  tokenHash: 'sessao-ficticia',
};

export function injectTestUser(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void {
  req.user = fixtureUser;
  req.sessionIdentity = fixtureSession;
  next();
}

export function createAgent(server: App): request.Agent {
  return request.agent(server).set('X-Doron-Request', '1');
}

export async function loginWithNewPassword(
  agent: request.Agent,
  account: UserWithTemporaryPassword,
  password: string,
): Promise<void> {
  await agent
    .post('/auth/login')
    .send({
      username: account.user.username,
      password: account.temporaryPassword,
    })
    .expect(200);
  await agent
    .post('/auth/change-password')
    .send({ currentPassword: account.temporaryPassword, newPassword: password })
    .expect(200);
}

export async function bootstrapManager(
  app: INestApplication<App>,
): Promise<request.Agent> {
  const created: UserWithTemporaryPassword = await app
    .get(UsersService)
    .bootstrap('gerencia-teste');
  const agent: request.Agent = createAgent(app.getHttpServer());
  await loginWithNewPassword(agent, created, 'Senha-ficticia-teste-42');
  return agent;
}
