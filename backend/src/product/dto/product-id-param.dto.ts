import { z } from 'zod';
import { postgresId } from '../../request-schemas';

export const productIdParamSchema = z.strictObject(
  { productId: postgresId('productId') },
  { error: 'Informe o identificador do produto.' },
);

export type ProductIdParamDto = z.infer<typeof productIdParamSchema>;
