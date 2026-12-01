import { z } from 'zod';
import type { DBStudioConfig } from '../types/index.js';

const postgresConnectionSchema = z.object({
  host: z.string(),
  port: z.number().optional().default(5432),
  database: z.string(),
  user: z.string(),
  password: z.string(),
  ssl: z.boolean().optional().default(false),
});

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

const connectionSchema = z.discriminatedUnion('adapter', [
  z.object({
    adapter: z.literal('postgresql'),
    connection: postgresConnectionSchema,
  }),
  z.object({
    adapter: z.literal('mysql'),
    connection: mysqlConnectionSchema,
  }),
  z.object({
    adapter: z.literal('sqlite'),
    connection: sqliteConnectionSchema,
  }),
  z.object({
    adapter: z.literal('mongodb'),
    connection: mongodbConnectionSchema,
  }),
]);

const studioSchema = z.object({
  port: z.number().optional().default(3000),
  host: z.string().optional().default('localhost'),
  basePath: z.string().optional().default('/'),
});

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