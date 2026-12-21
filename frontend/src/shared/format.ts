import type { Preparation, ProductSize, UserIdentity } from '../api/types';

export const MAX_POSTGRES_INTEGER: number = 2_147_483_647;

const currency: Intl.NumberFormat = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const dateTime: Intl.DateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

export function formatMoney(cents: number): string {
  const amount: bigint = BigInt(cents);
  const fraction: string = (amount % 100n).toString().padStart(2, '0');
  return currency
    .formatToParts(amount / 100n)
    .map((part: Intl.NumberFormatPart): string =>
      part.type === 'fraction' ? fraction : part.value,
    )
    .join('');
}

export function formatDateTime(value: string | null): string {
  return value ? dateTime.format(new Date(value)) : 'Sem previsão';
}

export function formatPreparation(value: Preparation): string {
  return value === 'fried' ? 'Frito' : 'Congelado';
}

export function formatSize(size: ProductSize): string {
  return size === 'party' ? 'Festa' : 'Lanche';
}

export function formatProductName(name: string, size: ProductSize): string {
  return `${name} — ${formatSize(size)}`;
}

export function formatResponsible(user: UserIdentity | null): string {
  return user?.username ?? 'Registro anterior sem autor';
}

export function parsePositiveInteger(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const value: number = Number(text);
  return Number.isInteger(value) && value >= 1 && value <= MAX_POSTGRES_INTEGER
    ? value
    : null;
}

export function parsePriceInCents(text: string): number | null {
  const match: RegExpMatchArray | null = text
    .trim()
    .match(/^(\d+)(?:[,.](\d{1,2}))?$/);
  if (!match) return null;
  const cents: number =
    Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= MAX_POSTGRES_INTEGER
    ? cents
    : null;
}
