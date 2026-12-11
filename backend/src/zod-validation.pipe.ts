import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ZodIssue, ZodSafeParseResult, ZodType } from 'zod';

function fieldPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((prefix: string, segment: PropertyKey): string => {
    if (typeof segment === 'number') {
      return `${prefix}[${segment}]`;
    }
    return prefix ? `${prefix}.${String(segment)}` : String(segment);
  }, '');
}

export class ZodValidationPipe<Output> implements PipeTransform<
  unknown,
  Output
> {
  constructor(private readonly schema: ZodType<Output>) {}

  transform(value: unknown): Output {
    const result: ZodSafeParseResult<Output> = this.schema.safeParse(value);
    if (result.success) {
      return result.data;
    }

    const messages: string[] = result.error.issues.flatMap(
      (issue: ZodIssue): string[] => {
        if (issue.code === 'unrecognized_keys') {
          return issue.keys.map(
            (key: string): string =>
              `${fieldPath([...issue.path, key])} é um campo não permitido.`,
          );
        }
        return [
          issue.path.length > 1
            ? `${fieldPath(issue.path)}: ${issue.message}`
            : issue.message,
        ];
      },
    );
    throw new BadRequestException(messages);
  }
}
