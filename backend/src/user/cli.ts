import { type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { UsersService } from './users.service';
import type { UserWithTemporaryPassword } from './user';

async function run(): Promise<void> {
  const [command, username, ...extraArguments]: string[] =
    process.argv.slice(2);
  if (
    (command !== 'bootstrap' && command !== 'recover') ||
    !username ||
    extraArguments.length !== 0
  ) {
    console.error('Uso: node dist/user/cli.js <bootstrap|recover> <username>');
    process.exitCode = 1;
    return;
  }

  const context: INestApplicationContext =
    await NestFactory.createApplicationContext(AppModule, {
      logger: ['error'],
      abortOnError: false,
    });
  try {
    const users: UsersService = context.get(UsersService);
    const result: UserWithTemporaryPassword =
      command === 'bootstrap'
        ? await users.bootstrap(username)
        : await users.recover(username);

    console.log(`Usuário: ${result.user.username}`);
    console.log(`Senha temporária: ${result.temporaryPassword}`);
    console.log('A senha deverá ser alterada no próximo acesso.');
  } finally {
    await context.close();
  }
}

void run().catch((error: unknown): void => {
  console.error(error instanceof Error ? error.message : 'Falha na operação.');
  process.exitCode = 1;
});
