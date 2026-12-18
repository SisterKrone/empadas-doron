import { z } from 'zod';
import { filledText, postgresInteger } from '../../request-schemas';
import { productSizes } from '../product-size';

export const productVariantSchema = z.strictObject({
  size: z.enum(productSizes, { error: 'size deve ser party ou snack.' }),
  priceInCents: postgresInteger('priceInCents', 0),
});

export type ProductVariantDto = z.infer<typeof productVariantSchema>;

export const createProductSchema = z.strictObject(
  {
    name: filledText('name'),
    ...productVariantSchema.shape,
  },
  { error: 'O produto deve ser um objeto.' },
);

export type CreateProductDto = z.infer<typeof createProductSchema>;
