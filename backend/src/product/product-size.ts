export const productSizes: readonly ['party', 'snack'] = ['party', 'snack'];

export type ProductSize = (typeof productSizes)[number];

export function productSizeLabel(size: ProductSize): string {
  return size === 'party' ? 'Festa' : 'Lanche';
}
