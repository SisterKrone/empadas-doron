import { z } from 'zod';

export const listProductsSchema = z.strictObject({
  includeInactive: z
    .enum(['true', 'false'], {
      error: 'includeInactive deve ser true ou false.',
    })
    .default('false')
    .transform((value: 'true' | 'false'): boolean => value === 'true'),
});

export type ListProductsDto = z.infer<typeof listProductsSchema>;
