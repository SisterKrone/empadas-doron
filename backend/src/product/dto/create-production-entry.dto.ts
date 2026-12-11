import { z } from 'zod';
import { postgresInteger } from '../../request-schemas';

export const createProductionEntrySchema = z.strictObject(
  { quantity: postgresInteger('quantity', 1) },
  { error: 'A entrada deve ser um objeto.' },
);

export type CreateProductionEntryDto = z.infer<
  typeof createProductionEntrySchema
>;
