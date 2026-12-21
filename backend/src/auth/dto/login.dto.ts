import { z } from 'zod';
import { usernameSchema } from '../../user/dto/user.dto';

export const passwordInputSchema = z
  .string({ error: 'A senha deve ser um texto.' })
  .min(1, { error: 'Informe a senha.' })
  .max(128, { error: 'A senha deve ter no máximo 128 caracteres.' });

export const loginSchema = z.strictObject({
  username: usernameSchema,
  password: passwordInputSchema,
});

export type LoginDto = z.infer<typeof loginSchema>;
