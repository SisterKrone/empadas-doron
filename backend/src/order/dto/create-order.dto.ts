import { z } from 'zod';
import { filledText } from '../../request-schemas';
import { orderItemSchema } from './order-item.dto';

const scheduleFormat: RegExp =
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const scheduleError: string =
  'scheduledAt deve conter data, hora e fuso em ISO 8601.';

const scheduledAtSchema = filledText('scheduledAt')
  .regex(scheduleFormat, { error: scheduleError })
  .transform(
    (timestamp: string, context: z.core.$RefinementCtx<string>): Date => {
      const parsed: Date = new Date(timestamp);
      const day: string = timestamp.slice(0, 10);
      const calendarDay: Date = new Date(`${day}T00:00:00Z`);
      if (
        !Number.isFinite(parsed.getTime()) ||
        !Number.isFinite(calendarDay.getTime()) ||
        calendarDay.toISOString().slice(0, 10) !== day ||
        day.startsWith('0000-')
      ) {
        context.addIssue({ code: 'custom', message: scheduleError });
        return z.NEVER;
      }
      return parsed;
    },
  );

export const createOrderSchema = z.strictObject(
  {
    items: z
      .array(orderItemSchema, { error: 'Informe pelo menos um item.' })
      .min(1, { error: 'Informe pelo menos um item.' }),
    customerName: filledText('customerName')
      .nullish()
      .transform(
        (name: string | null | undefined): string | null => name ?? null,
      ),
    scheduledAt: scheduledAtSchema
      .nullish()
      .transform((date: Date | null | undefined): Date | null => date ?? null),
  },
  { error: 'O pedido deve ser um objeto.' },
);

export type CreateOrderDto = z.infer<typeof createOrderSchema>;
