import { z } from 'zod';
import { filledText, postgresInteger } from '../../request-schemas';

export const createProductSchema = z.strictObject(
  {
    name: filledText('name'),
    priceInCents: postgresInteger('priceInCents', 0),
  },
  { error: 'O produto deve ser um objeto.' },
);

export type CreateProductDto = z.infer<typeof createProductSchema>;
