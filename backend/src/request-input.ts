import { BadRequestException } from '@nestjs/common';

const maxPostgresInteger: number = 2_147_483_647;

export function objectInput(
  value: unknown,
  field: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new BadRequestException(`${field} deve ser um objeto.`);
  }
  return value as Record<string, unknown>;
}

export function integerInput(
  value: unknown,
  field: string,
  minimum: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < minimum ||
    value > maxPostgresInteger
  ) {
    throw new BadRequestException(
      `${field} deve ser um inteiro entre ${minimum} e ${maxPostgresInteger}.`,
    );
  }
  return value;
}

export function textInput(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new BadRequestException(`${field} deve ser um texto preenchido.`);
  }
  return value.trim();
}

export function idInput(value: string, field: string): number {
  return integerInput(/^\d+$/.test(value) ? Number(value) : NaN, field, 1);
}
