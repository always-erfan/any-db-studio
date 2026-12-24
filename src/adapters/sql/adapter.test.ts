import { describe, expect, it } from 'vitest';
import type { SqlExecution } from './executor';
import { BaseSqlAdapter } from './adapter';
import {
  duckdbDialect,
  postgresDialect,
  sqlserverDialect,
  type SqlDialect,
} from './utils';
import type {
  AdapterCapabilities,
  RawQueryResult,
  TableInfo,
} from '../types';

interface ExecutedQuery {
  sql: string;
  params: unknown[];
}

class FakeSqlAdapter extends BaseSqlAdapter {
  readonly executed: ExecutedQuery[] = [];
  private results: SqlExecution[] = [];

  constructor(private readonly dialect: SqlDialect) {
    super();
  }

  queue(...results: SqlExecution[]): void {
    this.results.push(...results);
  }

  async connect(): Promise<void> {
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  async listTables(): Promise<TableInfo[]> {
    return [this.tableInfo()];
  }

  async getTable(name: string): Promise<TableInfo | null> {
    return name === 'users' ? this.tableInfo() : null;
  }

  async executeRaw(_query: string): Promise<RawQueryResult> {
    return { data: [], rowCount: 0 };
  }

  getCapabilities(): AdapterCapabilities {
    return {
      rawQueries: true,
      transactions: true,
      schemas: true,
      foreignKeys: true,
      fullTextSearch: true,
    };
  }

  protected getDialect(): SqlDialect {
    return this.dialect;
  }

  protected qualify(name: string): string {
    return `${this.dialect.quote('dbo')}.${this.dialect.quote(name)}`;
  }

  protected async execute(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlExecution> {
    this.executed.push({ sql, params });
    return this.results.shift() ?? { rows: [], rowCount: 0 };
  }

  private tableInfo(): TableInfo {
    return {
      name: 'users',
      schema: 'dbo',
      columns: [
        { name: 'id', type: 'int', nullable: false, primaryKey: true },
        { name: 'name', type: 'text', nullable: false, primaryKey: false },
      ],
      primaryKeys: ['id'],
    };
  }
}

describe('BaseSqlAdapter SQL generation', () => {
  it('uses OUTPUT INSERTED for SQL Server inserts and updates', async () => {
    const adapter = new FakeSqlAdapter(sqlserverDialect);
    adapter.queue({ rows: [{ id: 1, name: 'Ada' }], rowCount: 1 });
    adapter.queue({ rows: [{ id: 1, name: 'Grace' }], rowCount: 1 });

    const inserted = await adapter.insertRecord('users', { name: 'Ada' });
    const updated = await adapter.updateRecord('users', 1, {
      name: 'Grace',
    });

    expect(inserted).toEqual({ id: 1, name: 'Ada' });
    expect(updated).toEqual({ id: 1, name: 'Grace' });
    expect(adapter.executed[0]).toEqual({
      sql: 'INSERT INTO [dbo].[users] ([name]) OUTPUT INSERTED.* VALUES (@p1)',
      params: ['Ada'],
    });
    expect(adapter.executed[1]).toEqual({
      sql: 'UPDATE [dbo].[users] SET [name] = @p1 OUTPUT INSERTED.* WHERE [id] = @p2',
      params: ['Grace', 1],
    });
  });

  it('uses TOP 1 and OFFSET/FETCH pagination for SQL Server reads', async () => {
    const adapter = new FakeSqlAdapter(sqlserverDialect);
    adapter.queue({ rows: [{ id: 1, name: 'Ada' }], rowCount: 1 });
    adapter.queue({ rows: [{ id: 1, name: 'Ada' }], rowCount: 1 });
    adapter.queue({ rows: [{ count: 1 }], rowCount: 1 });
    adapter.queue({ rows: [{ id: 1, name: 'Ada' }], rowCount: 1 });
    adapter.queue({ rows: [{ count: 1 }], rowCount: 1 });

    await adapter.getRecordById('users', 1);
    const unsorted = await adapter.getRecords('users', {
      limit: 10,
      offset: 5,
    });
    const sorted = await adapter.getRecords('users', {
      limit: 10,
      offset: 5,
      sort: [{ field: 'name', direction: 'desc' }],
    });

    expect(unsorted.total).toBe(1);
    expect(sorted.total).toBe(1);
    expect(adapter.executed[0]).toEqual({
      sql: 'SELECT TOP 1 * FROM [dbo].[users] WHERE [id] = @p1',
      params: [1],
    });
    expect(adapter.executed[1]).toEqual({
      sql: 'SELECT * FROM [dbo].[users] ORDER BY (SELECT NULL) OFFSET @p2 ROWS FETCH NEXT @p1 ROWS ONLY',
      params: [10, 5],
    });
    expect(adapter.executed[2]).toEqual({
      sql: 'SELECT COUNT(*) AS count FROM [dbo].[users]',
      params: [],
    });
    expect(adapter.executed[3]).toEqual({
      sql: 'SELECT * FROM [dbo].[users] ORDER BY [name] DESC OFFSET @p2 ROWS FETCH NEXT @p1 ROWS ONLY',
      params: [10, 5],
    });
  });

  it('keeps LIMIT/OFFSET and RETURNING for other dialects', async () => {
    const pg = new FakeSqlAdapter(postgresDialect);
    pg.queue({ rows: [{ id: 1, name: 'Ada' }], rowCount: 1 });
    pg.queue({ rows: [{ id: 1 }], rowCount: 1 });
    pg.queue({ rows: [{ count: 1 }], rowCount: 1 });

    await pg.insertRecord('users', { name: 'Ada' });
    await pg.getRecords('users', { limit: 10, offset: 5 });

    expect(pg.executed[0]?.sql).toBe(
      'INSERT INTO "dbo"."users" ("name") VALUES ($1) RETURNING *'
    );
    expect(pg.executed[1]?.sql).toBe(
      'SELECT * FROM "dbo"."users" LIMIT $1 OFFSET $2'
    );

    const duckdb = new FakeSqlAdapter(duckdbDialect);
    duckdb.queue({ rows: [{ count: 0 }], rowCount: 1 });
    duckdb.queue({ rows: [], rowCount: 0 });
    await duckdb.getRecords('users', { limit: 10, offset: 5 });
    expect(duckdb.executed[0]?.sql).toBe(
      'SELECT * FROM "dbo"."users" LIMIT ? OFFSET ?'
    );
  });
});
