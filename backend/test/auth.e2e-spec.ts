import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Pool, type PoolClient } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import type { SessionIdentity } from '../src/auth/access';
import type { CreateProductDto } from '../src/product/dto/create-product.dto';
import type {
  User,
  UserIdentity,
  UserWithTemporaryPassword,
} from '../src/user/user';
import { UsersService } from '../src/user/users.service';
import { createAgent, loginWithNewPassword } from './auth-fixture';

const connectionString: string | undefined = process.env.TEST_DATABASE_URL;
const describeDatabase: typeof describe = connectionString
  ? describe
  : describe.skip;
const permanentPassword: string = 'Senha-ficticia-teste-123';

describeDatabase(
  'Autenticação, permissões e autoria com PostgreSQL',
  (): void => {
    const schema: string = `doron_auth_${randomUUID().replaceAll('-', '')}`;
    const admin: Pool = new Pool({ connectionString });
    const pool: Pool = new Pool({
      connectionString,
      options: `-c search_path=${schema}`,
    });
    let schemaCreated: boolean = false;
    let app: INestApplication<App> | undefined;
    let server: App;
    let users: UsersService;
    let managerAccount: UserWithTemporaryPassword;
    let manager: request.Agent;

    beforeAll(async (): Promise<void> => {
      await admin.query(`CREATE SCHEMA ${schema}`);
      schemaCreated = true;
      const { rows } = await pool.query<{ current_schema: string }>(
        'SELECT current_schema()',
      );
      if (rows[0]?.current_schema !== schema)
        throw new Error('Falha ao isolar o esquema de autenticação.');
      const fixture: TestingModule = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(Pool)
        .useValue(pool)
        .compile();
      app = fixture.createNestApplication<INestApplication<App>>();
      await app.init();
      server = app.getHttpServer();
      users = app.get(UsersService);
      managerAccount = await users.bootstrap('primeira-gerencia');
      manager = createAgent(server);
      await loginWithNewPassword(manager, managerAccount, permanentPassword);
    }, 20_000);

    afterAll(async (): Promise<void> => {
      try {
        if (app) await app.close();
        else await pool.end();
      } finally {
        try {
          if (schemaCreated) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        } finally {
          await admin.end();
        }
      }
    });

    async function createAccount(
      username: string,
      role: User['role'] = 'employee',
    ): Promise<UserWithTemporaryPassword> {
      const result: request.Response = await manager
        .post('/users')
        .send({ username, role })
        .expect(201);
      return result.body as UserWithTemporaryPassword;
    }

    it('protege as rotas operacionais, rejeita credenciais inválidas e exige cabeçalho nas mutações', async (): Promise<void> => {
      await request(server).get('/products').expect(401);
      await request(server).get('/orders/pickups/pending').expect(401);
      await request(server).get('/users').expect(401);
      await request(server)
        .post('/auth/login')
        .send({
          username: managerAccount.user.username,
          password: permanentPassword,
        })
        .expect(403);
      await createAgent(server)
        .post('/auth/login')
        .send({
          username: managerAccount.user.username,
          password: 'senha-incorreta',
        })
        .expect(401);
      const response: request.Response = await manager
        .get('/auth/me')
        .expect(200);
      expect(response.body).toMatchObject({
        username: managerAccount.user.username,
        role: 'manager',
        mustChangePassword: false,
      });
      expect(response.body).not.toHaveProperty('passwordHash');
      expect(response.body).not.toHaveProperty('password_hash');
      const logged: request.Agent = createAgent(server);
      const login: request.Response = await logged
        .post('/auth/login')
        .send({
          username: managerAccount.user.username,
          password: permanentPassword,
        })
        .expect(200);
      const cookies: string = String(login.headers['set-cookie']);
      expect(cookies).toContain('doron_session=');
      expect(cookies).toMatch(/HttpOnly/i);
      expect(cookies).toMatch(/SameSite=Strict/i);
      await request(server)
        .post('/products')
        .set('Cookie', cookies.split(';')[0])
        .send({ name: 'Não criado', size: 'party', priceInCents: 1 })
        .expect(403);
      await logged.post('/auth/logout').expect(204);
      await logged.get('/auth/me').expect(401);
    });

    it('limita as tentativas de login sem bloquear outra conta do mesmo IP', async (): Promise<void> => {
      const client: request.Agent = createAgent(server);
      for (let attempt: number = 0; attempt < 8; attempt += 1) {
        await client
          .post('/auth/login')
          .send({
            username: 'inexistente-teste',
            password: 'senha-ficticia-incorreta',
          })
          .expect(401);
      }
      await client
        .post('/auth/login')
        .send({
          username: 'INEXISTENTE-TESTE',
          password: 'senha-ficticia-incorreta',
        })
        .expect(429);
      await client
        .post('/auth/login')
        .send({
          username: managerAccount.user.username,
          password: permanentPassword,
        })
        .expect(200);
      await client.post('/auth/logout').expect(204);
    }, 20_000);

    it('recusa uma operação e o logout de uma aba com outra identidade sem invalidar a conta atual', async (): Promise<void> => {
      const account: UserWithTemporaryPassword =
        await createAccount('outra-aba');
      const employee: request.Agent = createAgent(server);
      await loginWithNewPassword(employee, account, permanentPassword);
      const expected: string = String(managerAccount.user.id);
      const product: request.Response = await manager
        .post('/products')
        .send({
          name: 'Empada de teste entre abas',
          size: 'snack',
          priceInCents: 550,
        })
        .expect(201);
      const { id }: { id: number } = product.body as { id: number };
      await employee
        .get('/products')
        .set('X-Doron-User-Id', expected)
        .expect(401);
      const rejected: request.Response = await employee
        .post(`/products/${id}/production-entries`)
        .set('X-Doron-User-Id', expected)
        .send({ quantity: 8 })
        .expect(401);
      expect(rejected.body).toMatchObject({ code: 'SESSION_CHANGED' });
      await employee
        .post('/auth/logout')
        .set('X-Doron-User-Id', expected)
        .expect(401);
      const current: request.Response = await employee
        .get('/auth/me')
        .expect(200);
      expect(current.body).toMatchObject({ id: account.user.id });
      await employee.get(`/products/${id}/production-entries`).expect(200, []);
    }, 15_000);

    it('revalida o acesso da Gerência se a conta foi desativada depois da autorização inicial', async (): Promise<void> => {
      const account: UserWithTemporaryPassword = await createAccount(
        'gerencia-revogada',
        'manager',
      );
      const secondManager: request.Agent = createAgent(server);
      await loginWithNewPassword(secondManager, account, permanentPassword);
      await secondManager.get('/users').expect(200);
      const { rows } = await pool.query<{ token_hash: string }>(
        'SELECT token_hash FROM auth_sessions WHERE user_id = $1',
        [account.user.id],
      );
      const actor: SessionIdentity = {
        userId: account.user.id,
        username: account.user.username,
        tokenHash: rows[0].token_hash,
      };

      await manager.patch(`/users/${account.user.id}/deactivate`).expect(200);
      // Simula uma operação que passou pelo guard antes de aguardar a transação.
      await expect(users.reactivate(account.user.id, actor)).rejects.toThrow(
        'Acesso não autenticado.',
      );
      const listed: User[] = (await manager.get('/users').expect(200))
        .body as User[];
      expect(
        listed.find((user: User): boolean => user.id === account.user.id),
      ).toMatchObject({ active: false });
      await manager.patch(`/users/${account.user.id}/reactivate`).expect(200);
      await expect(
        users.deactivate(managerAccount.user.id, actor),
      ).rejects.toThrow('Acesso não autenticado.');
      await manager.patch(`/users/${account.user.id}/deactivate`).expect(200);
    }, 15_000);

    it('obriga a troca da senha temporária e identifica os responsáveis por estoque, pedido e retirada', async (): Promise<void> => {
      const employeeAccount: UserWithTemporaryPassword =
        await createAccount('operador-teste');
      await manager
        .post('/users')
        .send({ username: ' OPERADOR-TESTE ', role: 'employee' })
        .expect(409);
      const employee: request.Agent = createAgent(server);
      const firstLogin: request.Response = await employee
        .post('/auth/login')
        .send({
          username: 'OPERADOR-TESTE',
          password: employeeAccount.temporaryPassword,
        })
        .expect(200);
      expect(firstLogin.body).toMatchObject({
        mustChangePassword: true,
        role: 'employee',
      });
      await employee.get('/products').expect(403);
      await employee.get('/auth/me').expect(200);
      await employee
        .post('/auth/change-password')
        .send({
          currentPassword: employeeAccount.temporaryPassword,
          newPassword: 'a'.repeat(14),
        })
        .expect(400);
      await employee
        .post('/auth/change-password')
        .send({
          currentPassword: employeeAccount.temporaryPassword,
          newPassword: employeeAccount.temporaryPassword,
        })
        .expect(400);
      await employee
        .post('/auth/change-password')
        .send({
          currentPassword: 'senha-errada',
          newPassword: permanentPassword,
        })
        .expect(400);
      await employee.get('/products').expect(403);
      await employee
        .post('/auth/change-password')
        .send({
          currentPassword: employeeAccount.temporaryPassword,
          newPassword: permanentPassword,
        })
        .expect(200);
      const oldCookie: string = String(firstLogin.headers['set-cookie']).split(
        ';',
      )[0];
      await request(server)
        .get('/auth/me')
        .set('Cookie', oldCookie)
        .expect(401);

      await employee.get('/users').expect(403);
      await employee
        .post('/users')
        .send({ username: 'indevido', role: 'employee' })
        .expect(403);
      const productInput: CreateProductDto = {
        name: 'Empada autoria',
        size: 'party',
        priceInCents: 450,
      };
      await employee.post('/products').send(productInput).expect(403);
      await employee
        .post('/products/batch')
        .send({
          name: 'Indevido',
          variants: [{ size: 'snack', priceInCents: 450 }],
        })
        .expect(403);
      const product: { id: number } = (
        await manager.post('/products').send(productInput).expect(201)
      ).body as { id: number };
      await employee.get('/products').expect(200);
      await employee.get(`/products/${product.id}`).expect(200);
      await employee
        .patch(`/products/${product.id}`)
        .send({ priceInCents: 100 })
        .expect(403);
      await employee.delete(`/products/${product.id}`).expect(403);
      await employee.patch(`/products/${product.id}/reactivate`).expect(403);
      const production: request.Response = await employee
        .post(`/products/${product.id}/production-entries`)
        .send({ quantity: 8 })
        .expect(201);
      const employeeIdentity: UserIdentity = {
        id: employeeAccount.user.id,
        username: employeeAccount.user.username,
      };
      const managerIdentity: UserIdentity = {
        id: managerAccount.user.id,
        username: managerAccount.user.username,
      };
      expect(production.body).toMatchObject({
        performedBy: employeeIdentity,
        quantity: 8,
      });
      const history: request.Response = await employee
        .get(`/products/${product.id}/production-entries`)
        .expect(200);
      expect(history.body).toMatchObject([
        { performedBy: employeeIdentity, quantity: 8 },
      ]);

      const order: request.Response = await employee
        .post('/orders')
        .send({
          items: [{ productId: product.id, preparation: 'fried', quantity: 5 }],
        })
        .expect(201);
      const { id }: { id: number } = order.body as { id: number };
      expect(order.body).toMatchObject({
        registeredBy: employeeIdentity,
        pickup: { confirmedBy: null },
      });
      const queue: request.Response = await employee
        .get('/orders/pickups/pending')
        .expect(200);
      expect(queue.body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            orderId: id,
            registeredBy: employeeIdentity,
          }),
        ]),
      );
      const pickup: request.Response = await manager
        .post(`/orders/${id}/pickup/confirm`)
        .expect(200);
      expect(pickup.body).toMatchObject({
        pickup: { confirmedBy: managerIdentity },
        registeredBy: employeeIdentity,
      });
      const retry: request.Response = await employee
        .post(`/orders/${id}/pickup/confirm`)
        .expect(200);
      expect(retry.body).toMatchObject({
        pickup: { confirmedBy: managerIdentity },
        message: 'Retirada já confirmada',
      });
      await manager
        .patch(`/users/${employeeAccount.user.id}/deactivate`)
        .expect(200);
      await employee.get('/auth/me').expect(401);
      const stored: request.Response = await manager
        .get(`/orders/${id}`)
        .expect(200);
      expect(stored.body).toMatchObject({
        registeredBy: employeeIdentity,
        pickup: { confirmedBy: managerIdentity },
      });
      await employee
        .post('/auth/login')
        .send({
          username: employeeAccount.user.username,
          password: permanentPassword,
        })
        .expect(401);
      await manager
        .patch(`/users/${employeeAccount.user.id}/reactivate`)
        .expect(200);
      await employee
        .post('/auth/login')
        .send({
          username: employeeAccount.user.username,
          password: permanentPassword,
        })
        .expect(200);
    }, 25_000);

    it('redefine senhas revogando sessões e mantém a última Gerência ativa', async (): Promise<void> => {
      await manager
        .patch(`/users/${managerAccount.user.id}/deactivate`)
        .expect(409);
      await manager
        .patch(`/users/${managerAccount.user.id}`)
        .send({ role: 'employee' })
        .expect(409);
      const account: UserWithTemporaryPassword =
        await createAccount('segundo-operador');
      const employee: request.Agent = createAgent(server);
      await loginWithNewPassword(employee, account, permanentPassword);
      const result: request.Response = await manager
        .post(`/users/${account.user.id}/reset-password`)
        .expect(200);
      const reset: UserWithTemporaryPassword =
        result.body as UserWithTemporaryPassword;
      expect(reset.user).toMatchObject({
        id: account.user.id,
        mustChangePassword: true,
      });
      await employee.get('/auth/me').expect(401);
      await employee
        .post('/auth/login')
        .send({ username: account.user.username, password: permanentPassword })
        .expect(401);
      await loginWithNewPassword(employee, reset, 'Nova-senha-ficticia-456');
      const promoted: request.Response = await manager
        .patch(`/users/${account.user.id}`)
        .send({ role: 'manager' })
        .expect(200);
      expect(promoted.body).toMatchObject({
        role: 'manager',
        id: account.user.id,
      });
      await employee.get('/auth/me').expect(401);
      await employee
        .post('/auth/login')
        .send({
          username: account.user.username,
          password: 'Nova-senha-ficticia-456',
        })
        .expect(200);
      await employee.get('/users').expect(200);

      const deactivations: request.Response[] = await Promise.all([
        manager.patch(`/users/${managerAccount.user.id}/deactivate`),
        employee.patch(`/users/${account.user.id}/deactivate`),
      ]);
      expect(
        deactivations
          .map((response: request.Response): number => response.status)
          .sort(),
      ).toEqual([200, 409]);
      const survivor: request.Agent =
        deactivations[0].status === 409 ? manager : employee;
      const listed: User[] = (await survivor.get('/users').expect(200))
        .body as User[];
      expect(
        listed.filter(
          (user: User): boolean => user.role === 'manager' && user.active,
        ),
      ).toHaveLength(1);
      // Restabelece o gerente de teste original para os cenários seguintes.
      if (deactivations[0].status === 200) {
        await survivor
          .patch(`/users/${managerAccount.user.id}/reactivate`)
          .expect(200);
        await manager
          .post('/auth/login')
          .send({
            username: managerAccount.user.username,
            password: permanentPassword,
          })
          .expect(200);
      }
    }, 25_000);

    it('recusa a alteração de preço se a Gerência perdeu acesso enquanto aguardava o produto', async (): Promise<void> => {
      const account: UserWithTemporaryPassword = await createAccount(
        'gerencia-preco',
        'manager',
      );
      const secondManager: request.Agent = createAgent(server);
      await loginWithNewPassword(secondManager, account, permanentPassword);
      const product: request.Response = await manager
        .post('/products')
        .send({
          name: 'Empada com preço bloqueado',
          size: 'party',
          priceInCents: 450,
        })
        .expect(201);
      const { id }: { id: number } = product.body as { id: number };

      async function waitForBlockedUpdate(blockerPid: number): Promise<void> {
        const deadline: number = Date.now() + 5_000;
        while (Date.now() < deadline) {
          const { rows } = await pool.query<{ blocked: boolean }>(
            `SELECT EXISTS (
             SELECT 1 FROM pg_stat_activity
             WHERE $1::integer = ANY(pg_blocking_pids(pid))
           ) AS blocked`,
            [blockerPid],
          );
          if (rows[0].blocked) return;
          await delay(20);
        }
        throw new Error(
          'A alteração de preço não aguardou o bloqueio do produto.',
        );
      }

      const blocker: PoolClient = await pool.connect();
      let updateStatus: Promise<number>;
      try {
        await blocker.query('BEGIN');
        const { rows } = await blocker.query<{ pid: number }>(
          'SELECT pg_backend_pid() AS pid FROM products WHERE id = $1 FOR UPDATE',
          [id],
        );
        updateStatus = secondManager
          .patch(`/products/${id}`)
          .send({ priceInCents: 600 })
          .then((response: request.Response): number => response.status);
        await waitForBlockedUpdate(rows[0].pid);
        await manager
          .patch(`/users/${account.user.id}/deactivate`)
          .timeout(5_000)
          .expect(200);
      } finally {
        try {
          await blocker.query('ROLLBACK');
        } finally {
          blocker.release();
        }
      }

      expect(await updateStatus).toBe(401);
      const current: request.Response = await manager
        .get(`/products/${id}`)
        .expect(200);
      expect(current.body).toMatchObject({ priceInCents: 450 });
    }, 20_000);

    it('permite recuperação local da Gerência, proíbe novo bootstrap e invalida sessões expiradas', async (): Promise<void> => {
      await expect(users.bootstrap('outro-bootstrap')).rejects.toThrow();
      const recovered: UserWithTemporaryPassword = await users.recover(
        managerAccount.user.username,
      );
      await manager.get('/auth/me').expect(401);
      await loginWithNewPassword(
        manager,
        recovered,
        'Senha-recuperada-ficticia-789',
      );
      await pool.query(
        "UPDATE auth_sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1",
        [managerAccount.user.id],
      );
      await manager.get('/auth/me').expect(401);
    }, 15_000);
  },
);
