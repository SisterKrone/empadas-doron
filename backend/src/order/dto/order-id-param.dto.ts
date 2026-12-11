import { z } from 'zod';
import { postgresId } from '../../request-schemas';

export const orderIdParamSchema = z.strictObject(
  { orderId: postgresId('orderId') },
  { error: 'Informe o identificador do pedido.' },
);

export type OrderIdParamDto = z.infer<typeof orderIdParamSchema>;
