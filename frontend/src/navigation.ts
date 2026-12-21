export type Page = 'pickups' | 'new-order' | 'products' | 'stock' | 'users';

export type Navigate = (page: Page) => void;
