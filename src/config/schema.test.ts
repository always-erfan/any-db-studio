import { describe, expect, it } from 'vitest';
import { configSchema, defineConfig } from './schema';

describe('configSchema', () => {
  it('applies postgres defaults', () => {
    const config = defineConfig({
      adapter: 'postgresql',
      connection: {
        host: 'localhost',
        database: 'app',
        user: 'postgres',
      },
    });

    expect(config.connection).toMatchObject({
      host: 'localhost',
      database: 'app',
      user: 'postgres',
      port: 5432,
      schema: 'public',
      maxConnections: 5,
    });
    expect(config.studio).toBeUndefined();
  });

  it('accepts a postgres connection string', () => {
    const config = configSchema.parse({
      adapter: 'postgresql',
      connection: { connectionString: 'postgres://localhost/app' },
    });

    expect(config.connection).toMatchObject({
      connectionString: 'postgres://localhost/app',
    });
  });

  it('does not apply postgres defaults to sqlite configs', () => {
    const config = configSchema.parse({
      adapter: 'sqlite',
      connection: { filename: './data.db' },
    });

    expect(config.connection).toEqual({ filename: './data.db' });
  });

  it('does not apply postgres defaults to mysql configs', () => {
    const config = configSchema.parse({
      adapter: 'mysql',
      connection: {
        host: 'localhost',
        database: 'app',
        user: 'root',
        password: 'secret',
      },
    });

    expect(config.connection).toMatchObject({ port: 3306 });
  });

  it('applies SQL Server defaults', () => {
    const config = defineConfig({
      adapter: 'sqlserver',
      connection: {
        host: 'localhost',
        database: 'app',
        user: 'sa',
        password: 'secret',
      },
    });

    expect(config.connection).toMatchObject({
      host: 'localhost',
      database: 'app',
      user: 'sa',
      port: 1433,
      schema: 'dbo',
      encrypt: true,
      trustServerCertificate: false,
      maxConnections: 5,
    });
  });

  it('accepts libSQL and DuckDB configs with defaults', () => {
    const libsql = configSchema.parse({
      adapter: 'libsql',
      connection: { url: 'file:./data.db', authToken: 'token' },
    });
    expect(libsql.connection).toEqual({
      url: 'file:./data.db',
      authToken: 'token',
    });

    const duckdb = configSchema.parse({
      adapter: 'duckdb',
      connection: {},
    });
    expect(duckdb.connection).toEqual({
      path: ':memory:',
      schema: 'main',
    });
  });

  it('rejects incomplete postgres configs', () => {
    expect(() =>
      configSchema.parse({
        adapter: 'postgresql',
        connection: { host: 'localhost' },
      })
    ).toThrow(/connectionString/);
  });

  it('rejects unknown adapters', () => {
    expect(() =>
      configSchema.parse({
        adapter: 'oracle',
        connection: {},
      })
    ).toThrow();
  });

  it('requires connection for custom adapters', () => {
    expect(() =>
      configSchema.parse({ adapter: 'custom' })
    ).toThrow();
  });

  it('normalizes studio defaults', () => {
    const config = configSchema.parse({
      adapter: 'sqlite',
      connection: { filename: ':memory:' },
      studio: {},
    });

    expect(config.studio).toEqual({
      port: 3000,
      host: 'localhost',
      basePath: '/',
    });
  });
});
