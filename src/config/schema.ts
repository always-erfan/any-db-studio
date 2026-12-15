import { z } from 'zod';
import type { DBStudioConfig } from '../types/index.js';

const mysqlConnectionSchema = z.object({
  host: z.string().min(1),
  port: z.number().int().positive().optional().default(3306),
  database: z.string().min(1),
  user: z.string().min(1),
  password: z.string(),
  ssl: z.boolean().optional(),
  maxConnections: z.number().int().positive().optional().default(5),
  allowPublicKeyRetrieval: z.boolean().optional().default(true),
});

const sqliteConnectionSchema = z.object({
  filename: z.string().min(1),
});

const mongodbConnectionSchema = z.object({
  uri: z.string().min(1),
  database: z.string().min(1),
});

const customConnectionSchema = z.record(z.string(), z.unknown());

const studioSchema = z.object({
  port: z.number().int().min(1).max(65535).optional().default(3000),
  host: z.string().min(1).optional().default('localhost'),
  basePath: z.string().optional().default('/'),
});

const postgresSSLSchema = z.union([
  z.boolean(),
  z.object({
    rejectUnauthorized: z.boolean().optional(),
    ca: z.string().optional(),
    cert: z.string().optional(),
    key: z.string().optional(),
  }),
]);

const postgresConnectionSchema = z
  .object({
    connectionString: z.string().min(1).optional(),
    host: z.string().min(1).optional(),
    port: z.number().int().positive().optional().default(5432),
    database: z.string().min(1).optional(),
    user: z.string().min(1).optional(),
    password: z.string().optional(),
    schema: z.string().min(1).optional().default('public'),
    ssl: postgresSSLSchema.optional(),
    maxConnections: z.number().int().positive().optional().default(5),
  })
  .refine(
    (value) =>
      Boolean(value.connectionString) ||
      Boolean(value.host && value.database && value.user),
    {
      message:
        'PostgreSQL config requires either "connectionString" or "host", "database" and "user"',
    }
  );

const baseConfigShape = {
  studio: studioSchema.optional(),
};

export const configSchema = z.discriminatedUnion('adapter', [
  z.object({
    adapter: z.literal('postgresql'),
    connection: postgresConnectionSchema,
    ...baseConfigShape,
  }),
  z.object({
    adapter: z.literal('mysql'),
    connection: mysqlConnectionSchema,
    ...baseConfigShape,
  }),
  z.object({
    adapter: z.literal('sqlite'),
    connection: sqliteConnectionSchema,
    ...baseConfigShape,
  }),
  z.object({
    adapter: z.literal('mongodb'),
    connection: mongodbConnectionSchema,
    ...baseConfigShape,
  }),
  z.object({
    adapter: z.literal('custom'),
    connection: customConnectionSchema,
    ...baseConfigShape,
  }),
]);

export type ValidatedConfig = z.output<typeof configSchema>;
export type ConfigInput = z.input<typeof configSchema>;

export function defineConfig(config: ConfigInput): ValidatedConfig {
  return configSchema.parse(config);
}

/**
 * Compile-time check that the validated schema stays compatible with the
 * public `DBStudioConfig` type.
 */
export type _ConfigTypeCheck = ValidatedConfig extends DBStudioConfig
  ? true
  : never;
