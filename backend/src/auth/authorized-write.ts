import { UnauthorizedException } from '@nestjs/common';
import type { PoolClient, QueryResult } from 'pg';
import type { DatabaseService } from '../database/database.service';
import type { UserIdentity } from '../user/user';
import type { SessionIdentity } from './access';

export async function lockActiveSession(
  client: PoolClient,
  session: SessionIdentity,
): Promise<void> {
  const result: QueryResult = await client.query(
    `SELECT 1 FROM auth_sessions
     WHERE token_hash = $1 AND user_id = $2 AND expires_at > clock_timestamp()
     FOR KEY SHARE`,
    [session.tokenHash, session.userId],
  );
  if (result.rowCount !== 1)
    throw new UnauthorizedException('Acesso não autenticado.');
}

export function authorizedWrite<Result>(
  database: DatabaseService,
  session: SessionIdentity,
  operation: (client: PoolClient, actor: UserIdentity) => Promise<Result>,
): Promise<Result> {
  return database.transaction(async (client: PoolClient): Promise<Result> => {
    const actor: UserIdentity = {
      id: session.userId,
      username: session.username,
    };
    const result: Result = await operation(client, actor);
    // Uma revogação ocorrida durante a espera pelos produtos desfaz toda a
    // operação. A partir desta conferência, o DELETE da sessão aguarda o commit.
    await lockActiveSession(client, session);
    return result;
  });
}
