import { z, type ZodTypeAny } from 'zod';
import { WalletApiError } from '@/api/errors';

export function parseApiPayload<TSchema extends ZodTypeAny>(schema: TSchema, payload: unknown, contractName: string): z.output<TSchema> {
  const parsed = schema.safeParse(payload);
  if (parsed.success) return parsed.data;
  throw new WalletApiError(
    'INVALID_RESPONSE',
    `WALLET backend returned an invalid ${contractName} response.`,
    { details: parsed.error.flatten() },
  );
}

export function parseClientInput<TSchema extends ZodTypeAny>(schema: TSchema, payload: unknown, inputName: string): z.output<TSchema> {
  const parsed = schema.safeParse(payload);
  if (parsed.success) return parsed.data;
  throw new WalletApiError(
    'VALIDATION_ERROR',
    `${inputName} did not pass client-side validation.`,
    { details: parsed.error.flatten() },
  );
}
