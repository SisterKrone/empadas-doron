import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import type {
  INestApplication,
  Type,
} from '../../backend/node_modules/@nestjs/common';
import type { TestingModule } from '../../backend/node_modules/@nestjs/testing';
import type { UserWithTemporaryPassword } from '../src/api/types';
import {
  TEST_MANAGER_PASSWORD,
  TEST_MANAGER_USERNAME,
  WRITE_HEADERS,
} from './test-auth';

interface TestPool {
  query(statement: string): Promise<{ rows: { current_schema?: string }[] }>;
  end(): Promise<void>;
}

interface TestPoolOptions {
  connectionString: string;
  options?: string;
}

const requireBackend = createRequire(
  new URL('../../backend/package.json', import.meta.url),
);

export default async function setup(): Promise<() => Promise<void>> {
  const connectionString: string | undefined = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'Defina TEST_DATABASE_URL para um banco PostgreSQL de desenvolvimento ou teste.',
    );
  }

  const { Pool } = requireBackend('pg') as {
    Pool: new (options: TestPoolOptions) => TestPool;
  };
  const { Test } = requireBackend(
    '@nestjs/testing',
  ) as typeof import('../../backend/node_modules/@nestjs/testing');
  const { AppModule } = requireBackend('./dist/app.module.js') as {
    AppModule: Type<object>;
  };
  const { DatabaseService } = requireBackend(
    './dist/database/database.service.js',
  ) as {
    DatabaseService: Type<{ initialize(): Promise<void> }>;
  };
  const { UsersService } = requireBackend('./dist/user/users.service.js') as {
    UsersService: Type<{
      bootstrap(username: string): Promise<UserWithTemporaryPassword>;
    }>;
  };

  const schema: string = `frontend_test_${randomUUID().replaceAll('-', '')}`;
  const admin: TestPool = new Pool({ connectionString });
  let schemaCreated: boolean = false;
  let pool: TestPool | undefined;
  let app: INestApplication | undefined;

  async function teardown(): Promise<void> {
    try {
      if (app) await app.close();
      else if (pool) await pool.end();
    } finally {
      try {
        if (schemaCreated) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      } finally {
        await admin.end();
      }
    }
  }

  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    schemaCreated = true;
    pool = new Pool({ connectionString, options: `-c search_path=${schema}` });
    const { rows } = await pool.query('SELECT current_schema()');
    if (rows[0]?.current_schema !== schema)
      throw new Error('Falha ao isolar o esquema de teste.');

    const fixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(Pool)
      .useValue(pool)
      .compile();
    app = fixture.createNestApplication({ logger: false });
    await app.get(DatabaseService).initialize();
    await app.listen(3301, '127.0.0.1');
    const account: UserWithTemporaryPassword = await app
      .get(UsersService)
      .bootstrap(TEST_MANAGER_USERNAME);
    const headers: Record<string, string> = {
      ...WRITE_HEADERS,
      'Content-Type': 'application/json',
    };
    const login: Response = await fetch('http://127.0.0.1:3301/auth/login', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        username: TEST_MANAGER_USERNAME,
        password: account.temporaryPassword,
      }),
    });
    const cookie: string | undefined = login.headers
      .get('set-cookie')
      ?.split(';')[0];
    if (!login.ok || !cookie)
      throw new Error('Falha ao autenticar a conta de teste.');
    const changed: Response = await fetch(
      'http://127.0.0.1:3301/auth/change-password',
      {
        method: 'POST',
        headers: { ...headers, Cookie: cookie },
        body: JSON.stringify({
          currentPassword: account.temporaryPassword,
          newPassword: TEST_MANAGER_PASSWORD,
        }),
      },
    );
    if (!changed.ok)
      throw new Error('Falha ao preparar a senha da conta de teste.');
    return teardown;
  } catch (error: unknown) {
    await teardown();
    throw error;
  }
}
