import { describe, expect, it } from 'vitest';
import { AdapterNotFoundError } from './errors';
import { adapterRegistry } from './index';
import { DuckDBAdapter } from './duckdb';
import { LibSQLAdapter } from './libsql';
import { MongoDBAdapter } from './mongodb';
import { MySQLAdapter } from './mysql';
import { PostgreSQLAdapter } from './postgres';
import { SQLServerAdapter } from './sqlserver';
import { SQLiteAdapter } from './sqlite';

describe('adapterRegistry', () => {
  it('registers every built-in adapter', () => {
    expect(adapterRegistry.list()).toEqual(
      expect.arrayContaining([
        'sqlite',
        'postgresql',
        'mysql',
        'mongodb',
        'sqlserver',
        'libsql',
        'duckdb',
      ])
    );
  });

  it('creates the right adapter for each config', () => {
    expect(
      adapterRegistry.create({
        adapter: 'sqlite',
        connection: { filename: ':memory:' },
      })
    ).toBeInstanceOf(SQLiteAdapter);

    expect(
      adapterRegistry.create({
        adapter: 'postgresql',
        connection: {
          host: 'localhost',
          database: 'app',
          user: 'postgres',
        },
      })
    ).toBeInstanceOf(PostgreSQLAdapter);

    expect(
      adapterRegistry.create({
        adapter: 'mysql',
        connection: {
          host: 'localhost',
          database: 'app',
          user: 'root',
          password: '',
        },
      })
    ).toBeInstanceOf(MySQLAdapter);

    expect(
      adapterRegistry.create({
        adapter: 'mongodb',
        connection: { uri: 'mongodb://localhost:27017', database: 'app' },
      })
    ).toBeInstanceOf(MongoDBAdapter);

    expect(
      adapterRegistry.create({
        adapter: 'sqlserver',
        connection: {
          host: 'localhost',
          database: 'app',
          user: 'sa',
          password: 'secret',
        },
      })
    ).toBeInstanceOf(SQLServerAdapter);

    expect(
      adapterRegistry.create({
        adapter: 'libsql',
        connection: { url: 'file::memory:' },
      })
    ).toBeInstanceOf(LibSQLAdapter);

    expect(
      adapterRegistry.create({
        adapter: 'duckdb',
        connection: {},
      })
    ).toBeInstanceOf(DuckDBAdapter);
  });

  it('rejects unknown adapters', () => {
    expect(() =>
      adapterRegistry.create({
        adapter: 'oracle',
        connection: {},
      } as never)
    ).toThrow(AdapterNotFoundError);
  });
});
