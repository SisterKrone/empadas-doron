import { z } from 'zod';
import { postgresId } from '../../request-schemas';
import { userRoles } from '../user';

export const usernameSchema = z
  .string({ error: 'Informe o nome de usuário.' })
  .trim()
  .regex(/^[A-Za-z0-9._-]{3,64}$/, {
    error:
      'O nome de usuário deve ter entre 3 e 64 letras, números, pontos, hífens ou sublinhados.',
  })
  .toLowerCase();

const roleSchema = z.enum(userRoles, {
  error: 'O perfil deve ser Gerência ou Funcionário.',
});

export const createUserSchema = z.strictObject({
  username: usernameSchema,
  role: roleSchema,
});

export const updateUserRoleSchema = z.strictObject({
  role: roleSchema,
});

export const userIdParamSchema = z.strictObject({
  userId: postgresId('userId'),
});

export type CreateUserDto = z.infer<typeof createUserSchema>;
export type UpdateUserRoleDto = z.infer<typeof updateUserRoleSchema>;
export type UserIdParamDto = z.infer<typeof userIdParamSchema>;
