import { z } from 'zod';
import { postgresInteger } from '../../request-schemas';
import { preparations } from '../preparation';

export const orderItemSchema = z.strictObject(
  {
    productId: postgresInteger('productId', 1),
    preparation: z.enum(preparations, {
      error: 'preparation deve ser fried ou frozen.',
    }),
    quantity: postgresInteger('quantity', 1),
  },
  { error: 'O item deve ser um objeto.' },
);

export type OrderItemDto = z.infer<typeof orderItemSchema>;
