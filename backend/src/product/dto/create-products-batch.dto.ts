import { z } from 'zod';
import { filledText } from '../../request-schemas';
import {
  productVariantSchema,
  type ProductVariantDto,
} from './create-product.dto';

export const createProductsBatchSchema = z.strictObject(
  {
    name: filledText('name'),
    variants: z
      .array(productVariantSchema, { error: 'Informe os tamanhos do produto.' })
      .min(1, { error: 'Informe pelo menos um tamanho.' })
      .max(2, { error: 'Informe no máximo dois tamanhos.' })
      .refine(
        (variants: ProductVariantDto[]): boolean =>
          new Set(
            variants.map((variant: ProductVariantDto): string => variant.size),
          ).size === variants.length,
        { error: 'Os tamanhos do cadastro devem ser diferentes.' },
      ),
  },
  { error: 'O cadastro deve ser um objeto.' },
);

export type CreateProductsBatchDto = z.infer<typeof createProductsBatchSchema>;
