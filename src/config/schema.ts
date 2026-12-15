import { z } from 'zod';
import type { DBStudioConfig } from '../types/index.js';


const mysqlConnectionSchema = z.object({
  host: z.string(),
  port: z.number().optional().default(3306),
  database: z.string(),
  user: z.string(),
  password: z.string(),
});

const sqliteConnectionSchema = z.object({
  filename: z.string(),
});

const mongodbConnectionSchema = z.object({
  uri: z.string(),
  database: z.string(),
});


const studioSchema = z.object({
  port: z.number().optional().default(3000),
  host: z.string().optional().default('localhost'),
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
    connectionString: z.string().optional(),
    host: z.string().optional(),
    port: z.number().optional().default(5432),
    database: z.string().optional(),
    user: z.string().optional(),
    password: z.string().optional(),
    schema: z.string().optional().default('public'),
    ssl: postgresSSLSchema.optional(),
    maxConnections: z.number().optional().default(5),
  })
  .refine(
    (value) => Boolean(value.connectionString) || Boolean(value.host && value.database && value.user),
    { message: 'PostgreSQL config requires either "connectionString" or "host", "database" and "user"' }
  );


export const configSchema = z.object({
  adapter: z.enum(['postgresql', 'mysql', 'sqlite', 'mongodb', 'custom']),
  connection: z.union([
    postgresConnectionSchema,
    mysqlConnectionSchema,
    sqliteConnectionSchema,
    mongodbConnectionSchema,
  ]),
  studio: studioSchema.optional(),
});

export function defineConfig(config: DBStudioConfig): DBStudioConfig {
  return configSchema.parse(config);
}

export type ValidatedConfig = z.infer<typeof configSchema>;