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

const sqlserverConnectionSchema = z.object({
  host: z.string().min(1),
  port: z.number().int().positive().optional().default(1433),
  database: z.string().min(1),
  user: z.string().min(1),
  password: z.string(),
  schema: z.string().min(1).optional().default('dbo'),
  encrypt: z.boolean().optional().default(true),
  trustServerCertificate: z.boolean().optional().default(false),
  instanceName: z.string().min(1).optional(),
  maxConnections: z.number().int().positive().optional().default(5),
});

const libsqlConnectionSchema = z.object({
  url: z.string().min(1),
  authToken: z.string().optional(),
});

const duckdbConnectionSchema = z.object({
  path: z.string().min(1).optional().default(':memory:'),
  schema: z.string().min(1).optional().default('main'),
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
    adapter: z.literal('sqlserver'),
    connection: sqlserverConnectionSchema,
    ...baseConfigShape,
  }),
  z.object({
    adapter: z.literal('libsql'),
    connection: libsqlConnectionSchema,
    ...baseConfigShape,
  }),
  z.object({
    adapter: z.literal('duckdb'),
    connection: duckdbConnectionSchema,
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

const capturedConfigKey = Symbol.for('any-db-studio.captured-config');

function configStore(): Record<PropertyKey, unknown> {
  return globalThis as unknown as Record<PropertyKey, unknown>;
}

/**
 * Clear the side-channel value written by `defineConfig`.
 * Used by the loader before importing a config file.
 */
export function clearCapturedConfig(): void {
  delete configStore()[capturedConfigKey];
}

/**
 * Read the last value passed to `defineConfig` in this process.
 * Allows config files that call `defineConfig({...})` without exporting it.
 */
export function getCapturedConfig(): unknown {
  const entry = configStore()[capturedConfigKey];
  if (entry && typeof entry === 'object' && 'value' in entry) {
    return (entry as { value?: unknown }).value;
  }
  return undefined;
}

export function defineConfig(config: ConfigInput): ValidatedConfig {
  const validated = configSchema.parse(config);
  configStore()[capturedConfigKey] = { value: validated };
  return validated;
}

/**
 * Compile-time check that the validated schema stays compatible with the
 * public `DBStudioConfig` type.
 */
export type _ConfigTypeCheck = ValidatedConfig extends DBStudioConfig
  ? true
  : never;
