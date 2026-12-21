import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DatabaseError, type PoolClient } from 'pg';
import type { SessionIdentity } from '../auth/access';
import { lockActiveSession } from '../auth/authorized-write';
import { generateTemporaryPassword, hashPassword } from '../auth/password';
import { DatabaseService } from '../database/database.service';
import {
  usernameSchema,
  type CreateUserDto,
  type UpdateUserRoleDto,
} from './dto/user.dto';
import {
  presentUser,
  userColumns,
  type User,
  type UserRow,
  type UserWithTemporaryPassword,
} from './user';

interface TemporaryCredentials {
  temporaryPassword: string;
  passwordHash: string;
}

async function temporaryCredentials(): Promise<TemporaryCredentials> {
  const temporaryPassword: string = generateTemporaryPassword();
  const passwordHash: string = await hashPassword(temporaryPassword);
  return { temporaryPassword, passwordHash };
}

@Injectable()
export class UsersService {
  constructor(private readonly database: DatabaseService) {}

  async list(): Promise<User[]> {
    const { rows } = await this.database.query<UserRow>(
      `SELECT ${userColumns} FROM users ORDER BY username`,
    );
    return rows.map(presentUser);
  }

  async create(
    dto: CreateUserDto,
    actor: SessionIdentity,
  ): Promise<UserWithTemporaryPassword> {
    const credentials: TemporaryCredentials = await temporaryCredentials();
    return this.managedTransaction(
      actor,
      (client: PoolClient): Promise<UserWithTemporaryPassword> =>
        this.insertUser(client, dto, credentials),
    );
  }

  async updateRole(
    id: number,
    { role }: UpdateUserRoleDto,
    actor: SessionIdentity,
  ): Promise<User> {
    return this.managedTransaction(
      actor,
      async (client: PoolClient): Promise<User> => {
        const user: UserRow = await this.lockUser(client, id);
        if (user.role === role) {
          return presentUser(user);
        }
        if (role !== 'manager') {
          await this.ensureOtherActiveManager(client, user);
        }
        const { rows } = await client.query<UserRow>(
          `UPDATE users SET role = $2 WHERE id = $1 RETURNING ${userColumns}`,
          [id, role],
        );
        await this.revokeSessions(client, id);
        return presentUser(rows[0]);
      },
    );
  }

  async deactivate(id: number, actor: SessionIdentity): Promise<User> {
    return this.managedTransaction(
      actor,
      async (client: PoolClient): Promise<User> => {
        const user: UserRow = await this.lockUser(client, id);
        await this.ensureOtherActiveManager(client, user);
        const { rows } = await client.query<UserRow>(
          `UPDATE users SET active = FALSE WHERE id = $1 RETURNING ${userColumns}`,
          [id],
        );
        await this.revokeSessions(client, id);
        return presentUser(rows[0]);
      },
    );
  }

  async reactivate(id: number, actor: SessionIdentity): Promise<User> {
    return this.managedTransaction(
      actor,
      async (client: PoolClient): Promise<User> => {
        await this.lockUser(client, id);
        const { rows } = await client.query<UserRow>(
          `UPDATE users SET active = TRUE WHERE id = $1 RETURNING ${userColumns}`,
          [id],
        );
        return presentUser(rows[0]);
      },
    );
  }

  async resetPassword(
    id: number,
    actor: SessionIdentity,
  ): Promise<UserWithTemporaryPassword> {
    const credentials: TemporaryCredentials = await temporaryCredentials();
    return this.managedTransaction(
      actor,
      async (client: PoolClient): Promise<UserWithTemporaryPassword> => {
        await this.lockUser(client, id);
        return this.setTemporaryPassword(client, id, credentials);
      },
    );
  }

  async bootstrap(username: string): Promise<UserWithTemporaryPassword> {
    const normalizedUsername: string = usernameSchema.parse(username);
    const credentials: TemporaryCredentials = await temporaryCredentials();
    return this.accountTransaction(
      async (client: PoolClient): Promise<UserWithTemporaryPassword> => {
        const { rows } = await client.query<{ has_users: boolean }>(
          'SELECT EXISTS (SELECT 1 FROM users) AS has_users',
        );
        if (rows[0].has_users) {
          throw new ConflictException(
            'A criação inicial de Gerência exige que ainda não existam usuários.',
          );
        }
        return this.insertUser(
          client,
          { username: normalizedUsername, role: 'manager' },
          credentials,
        );
      },
    );
  }

  async recover(username: string): Promise<UserWithTemporaryPassword> {
    const normalizedUsername: string = usernameSchema.parse(username);
    const credentials: TemporaryCredentials = await temporaryCredentials();
    return this.accountTransaction(
      async (client: PoolClient): Promise<UserWithTemporaryPassword> => {
        const { rows } = await client.query<UserRow>(
          `SELECT ${userColumns} FROM users
           WHERE username = $1 AND role = 'manager' AND active
           FOR NO KEY UPDATE`,
          [normalizedUsername],
        );
        const user: UserRow | undefined = rows[0];
        if (!user) {
          throw new NotFoundException(
            'Conta ativa de Gerência não encontrada.',
          );
        }
        return this.setTemporaryPassword(client, user.id, credentials);
      },
    );
  }

  private async accountTransaction<Result>(
    operation: (client: PoolClient) => Promise<Result>,
  ): Promise<Result> {
    return this.database.transaction(
      async (client: PoolClient): Promise<Result> => {
        // A contagem de gerentes ativos é válida durante toda a alteração.
        await client.query('SELECT pg_advisory_xact_lock(972702)');
        return operation(client);
      },
    );
  }

  private async managedTransaction<Result>(
    actor: SessionIdentity,
    operation: (client: PoolClient) => Promise<Result>,
  ): Promise<Result> {
    return this.accountTransaction(
      async (client: PoolClient): Promise<Result> => {
        // A autorização deve continuar válida após aguardar o bloqueio de contas.
        const { rows } = await client.query<UserRow>(
          `SELECT ${userColumns} FROM users WHERE id = $1 FOR NO KEY UPDATE`,
          [actor.userId],
        );
        const manager: UserRow | undefined = rows[0];
        await lockActiveSession(client, actor);
        if (!manager?.active)
          throw new UnauthorizedException('Acesso não autenticado.');
        if (manager.role !== 'manager' || manager.must_change_password)
          throw new ForbiddenException(
            'Esta operação é exclusiva da Gerência autenticada.',
          );
        return operation(client);
      },
    );
  }

  private async insertUser(
    client: PoolClient,
    { username, role }: CreateUserDto,
    { temporaryPassword, passwordHash }: TemporaryCredentials,
  ): Promise<UserWithTemporaryPassword> {
    try {
      const { rows } = await client.query<UserRow>(
        `INSERT INTO users (username, role, password_hash)
         VALUES ($1, $2, $3) RETURNING ${userColumns}`,
        [username, role, passwordHash],
      );
      return { user: presentUser(rows[0]), temporaryPassword };
    } catch (error: unknown) {
      if (
        error instanceof DatabaseError &&
        error.code === '23505' &&
        error.constraint === 'users_username_unique'
      ) {
        throw new ConflictException('Já existe um usuário com esse nome.');
      }
      throw error;
    }
  }

  private async lockUser(client: PoolClient, id: number): Promise<UserRow> {
    const { rows } = await client.query<UserRow>(
      `SELECT ${userColumns} FROM users WHERE id = $1 FOR NO KEY UPDATE`,
      [id],
    );
    const user: UserRow | undefined = rows[0];
    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }
    return user;
  }

  private async ensureOtherActiveManager(
    client: PoolClient,
    user: UserRow,
  ): Promise<void> {
    if (user.role !== 'manager' || !user.active) {
      return;
    }
    const { rows } = await client.query<{ has_other_manager: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM users WHERE role = 'manager' AND active AND id <> $1
       ) AS has_other_manager`,
      [user.id],
    );
    if (!rows[0].has_other_manager) {
      throw new ConflictException(
        'O sistema precisa manter pelo menos uma conta ativa de Gerência.',
      );
    }
  }

  private async setTemporaryPassword(
    client: PoolClient,
    id: number,
    { temporaryPassword, passwordHash }: TemporaryCredentials,
  ): Promise<UserWithTemporaryPassword> {
    const { rows } = await client.query<UserRow>(
      `UPDATE users SET password_hash = $2, must_change_password = TRUE
       WHERE id = $1 RETURNING ${userColumns}`,
      [id, passwordHash],
    );
    await this.revokeSessions(client, id);
    return { user: presentUser(rows[0]), temporaryPassword };
  }

  private async revokeSessions(client: PoolClient, id: number): Promise<void> {
    await client.query('DELETE FROM auth_sessions WHERE user_id = $1', [id]);
  }
}
