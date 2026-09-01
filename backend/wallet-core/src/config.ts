import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('127.0.0.1'),
  DATABASE_URL: z.string().default('postgresql://postgres:postgres@127.0.0.1:5432/wallet_core'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  WALLET_DEV_ACTOR_ENABLED: z.coerce.boolean().optional(),
  WEBHOOK_MASTER_KEY: z.string().min(16).default('sandbox_webhook_master_key_32_bytes_long_min_12345'),
});

export type Config = z.infer<typeof configSchema> & { WALLET_DEV_ACTOR_ENABLED: boolean };

let cachedConfig: Config | null = null;

export function getConfig(): Config {
  if (cachedConfig) return cachedConfig;

  const parsed = configSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Invalid backend configuration:', parsed.error.format());
    throw new Error('Configuration validation failed');
  }

  const isProd = parsed.data.NODE_ENV === 'production';
  // In production, default WALLET_DEV_ACTOR_ENABLED to false safely
  const devActorEnabled = parsed.data.WALLET_DEV_ACTOR_ENABLED ?? (!isProd);

  // Fail closed: WALLET_DEV_ACTOR_ENABLED must not be true in production
  if (isProd && devActorEnabled) {
    throw new Error('FATAL: WALLET_DEV_ACTOR_ENABLED cannot be enabled in production mode');
  }

  cachedConfig = {
    ...parsed.data,
    WALLET_DEV_ACTOR_ENABLED: devActorEnabled,
  };
  return cachedConfig;
}
