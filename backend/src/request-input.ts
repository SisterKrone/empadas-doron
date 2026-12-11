import { BadRequestException } from '@nestjs/common';

export const maxPostgresInteger: number = 2_147_483_647;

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
