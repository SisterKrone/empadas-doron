export type Page = 'pickups' | 'new-order' | 'products' | 'stock';

export type Navigate = (page: Page) => void;
