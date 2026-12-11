import type { z } from 'zod';
import { createProductSchema } from './create-product.dto';

export const updateProductSchema = createProductSchema
  .pick({ name: true, priceInCents: true })
  .partial()
  .refine(
    (input): boolean =>
      input.name !== undefined || input.priceInCents !== undefined,
    { error: 'Informe name ou priceInCents.' },
  );

export type UpdateProductDto = z.infer<typeof updateProductSchema>;
