import { z } from 'zod';
import { passwordInputSchema } from './login.dto';

export const changePasswordSchema = z.strictObject({
  currentPassword: passwordInputSchema,
  newPassword: passwordInputSchema.min(15, {
    error: 'A nova senha deve ter pelo menos 15 caracteres.',
  }),
});

export type ChangePasswordDto = z.infer<typeof changePasswordSchema>;
