import { z, type ZodNumber, type ZodString, type ZodType } from 'zod';
import { maxPostgresInteger } from './request-input';

export function filledText(field: string): ZodString {
  const message: string = `${field} deve ser um texto preenchido.`;
  return z
    .string({ error: message })
    .trim()
    .min(1, { error: message })
    .refine((value: string): boolean => !value.includes('\0'), {
      error: message,
    });
}

export function postgresInteger(field: string, minimum: number): ZodNumber {
  const message: string = `${field} deve ser um inteiro entre ${minimum} e ${maxPostgresInteger}.`;
  return z
    .number({ error: message })
    .refine(
      (value: number): boolean =>
        Number.isInteger(value) &&
        value >= minimum &&
        value <= maxPostgresInteger,
      { error: message },
    );
}

export function postgresId(field: string): ZodType<number> {
  const message: string = `${field} deve conter apenas dígitos.`;
  return z
    .string({ error: message })
    .regex(/^\d+$/, { error: message })
    .transform((value: string): number => Number(value))
    .pipe(postgresInteger(field, 1));
}
