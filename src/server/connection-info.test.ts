import { describe, expect, it } from 'vitest';
import { describeConnection } from './connection-info';

describe('describeConnection', () => {
  it('describes SQL Server connections with schema defaults', () => {
    expect(
      describeConnection({
        adapter: 'sqlserver',
        connection: {
          host: 'localhost',
          database: 'app',
          user: 'sa',
          password: 'secret',
        },
      } as never)
    ).toEqual({
      host: 'localhost',
      port: 1433,
      database: 'app',
      schema: 'dbo',
    });
  });

  it('describes local and remote libSQL connections', () => {
    expect(
      describeConnection({
        adapter: 'libsql',
        connection: { url: 'file:./data/app.db' },
      } as never)
    ).toEqual({ database: './data/app.db', file: 'app.db' });

    expect(
      describeConnection({
        adapter: 'libsql',
        connection: { url: 'libsql://demo.turso.io' },
      } as never)
    ).toEqual({ host: 'demo.turso.io' });

    expect(
      describeConnection({
        adapter: 'libsql',
        connection: { url: ':memory:' },
      } as never)
    ).toEqual({ database: ':memory:' });
  });

  it('describes DuckDB connections', () => {
    expect(
      describeConnection({
        adapter: 'duckdb',
        connection: {},
      } as never)
    ).toEqual({ schema: 'main', database: ':memory:' });

    expect(
      describeConnection({
        adapter: 'duckdb',
        connection: { path: '/tmp/analytics.duckdb' },
      } as never)
    ).toEqual({
      schema: 'main',
      database: '/tmp/analytics.duckdb',
      file: 'analytics.duckdb',
    });
  });
});
