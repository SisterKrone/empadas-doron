import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { PoolClient, QueryResult } from 'pg';
import { DatabaseService } from '../database/database.service';
import {
  presentUser,
  userColumns,
  type User,
  type UserRow,
} from '../user/user';
import { assertExpectedUser, type SessionIdentity } from './access';
import { lockActiveSession } from './authorized-write';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { LoginDto } from './dto/login.dto';
import { LoginAttempts } from './login-attempts';
import { hashPassword, verifyPassword } from './password';
import {
  hashSessionToken,
  newSessionToken,
  SESSION_DURATION_SECONDS,
} from './session';

interface CredentialRow extends UserRow {
  password_hash: string;
}

export interface SessionResult {
  user: User;
  token: string;
}

@Injectable()
export class AuthService {
  private readonly attempts: LoginAttempts = new LoginAttempts();

  constructor(private readonly database: DatabaseService) {}

  async login(
    dto: LoginDto,
    ip: string,
    previousToken: string | null,
  ): Promise<SessionResult> {
    const successfulAttempt: () => void = this.attempts.begin(ip, dto.username);
    const result: SessionResult | null = await this.database.transaction(
      async (client: PoolClient): Promise<SessionResult | null> => {
        const { rows } = await client.query<CredentialRow>(
          `SELECT ${userColumns}, password_hash FROM users WHERE username = $1 FOR NO KEY UPDATE`,
          [dto.username],
        );
        const account: CredentialRow | undefined = rows[0];
        const passwordMatches: boolean = await verifyPassword(
          dto.password,
          account?.password_hash ?? null,
        );
        if (!account?.active || !passwordMatches) return null;

        if (previousToken) {
          await client.query(
            'DELETE FROM auth_sessions WHERE token_hash = $1',
            [hashSessionToken(previousToken)],
          );
        }
        return {
          user: presentUser(account),
          token: await this.issueSession(client, account.id),
        };
      },
    );

    if (!result) throw new UnauthorizedException('Usuário ou senha inválidos.');
    successfulAttempt();
    return result;
  }

  async authenticate(token: string): Promise<User | null> {
    const { rows } = await this.database.query<UserRow>(
      `SELECT u.id, u.username, u.role, u.active, u.must_change_password
        FROM auth_sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`,
      [hashSessionToken(token)],
    );
    return rows[0] ? presentUser(rows[0]) : null;
  }

  async logout(
    token: string | null,
    expectedUserId: string | undefined,
  ): Promise<void> {
    if (!token) return;
    if (expectedUserId !== undefined) {
      const user: User | null = await this.authenticate(token);
      if (user) assertExpectedUser(expectedUserId, user);
    }
    await this.database.query(
      'DELETE FROM auth_sessions WHERE token_hash = $1',
      [hashSessionToken(token)],
    );
  }

  async changePassword(
    session: SessionIdentity,
    dto: ChangePasswordDto,
  ): Promise<SessionResult> {
    const userId: number = session.userId;
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'A nova senha deve ser diferente da senha atual.',
      );
    }
    return this.database.transaction(
      async (client: PoolClient): Promise<SessionResult> => {
        const { rows } = await client.query<CredentialRow>(
          `SELECT ${userColumns}, password_hash FROM users WHERE id = $1 FOR NO KEY UPDATE`,
          [userId],
        );
        const account: CredentialRow | undefined = rows[0];
        await lockActiveSession(client, session);
        if (!account?.active)
          throw new UnauthorizedException('Acesso não autenticado.');

        const verified: boolean = await verifyPassword(
          dto.currentPassword,
          account.password_hash,
        );
        if (!verified) throw new BadRequestException('Senha atual inválida.');

        const passwordHash: string = await hashPassword(dto.newPassword);
        const updated: QueryResult<UserRow> = await client.query<UserRow>(
          `UPDATE users SET password_hash = $1, must_change_password = false WHERE id = $2 RETURNING ${userColumns}`,
          [passwordHash, userId],
        );
        await client.query('DELETE FROM auth_sessions WHERE user_id = $1', [
          userId,
        ]);
        return {
          user: presentUser(updated.rows[0]),
          token: await this.issueSession(client, userId),
        };
      },
    );
  }

  private async issueSession(
    client: PoolClient,
    userId: number,
  ): Promise<string> {
    const token: string = newSessionToken();
    await client.query(
      'DELETE FROM auth_sessions WHERE user_id = $1 AND expires_at <= now()',
      [userId],
    );
    await client.query(
      `INSERT INTO auth_sessions (token_hash, user_id, expires_at)
        VALUES ($1, $2, now() + $3 * interval '1 second')`,
      [hashSessionToken(token), userId, SESSION_DURATION_SECONDS],
    );
    return token;
  }
}
