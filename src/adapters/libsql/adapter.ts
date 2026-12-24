import type { Client, InValue } from '@libsql/client';
import { loadDriver } from '../load-driver';
import { ConnectionError, QueryError } from '../errors';
import { BaseSqlAdapter } from '../sql/adapter';
import type { SqlExecution } from '../sql/executor';
import { libsqlDialect, type SqlDialect } from '../sql/utils';
import { normalizeBigInt, normalizeRow } from '../sql/values';
import {
  getSqliteTable,
  listSqliteTables,
  type SqliteQuery,
} from '../sqlite/introspection';
import type {
  AdapterCapabilities,
  RawQueryResult,
  TableInfo,
} from '../types';
import type { LibSQLConnectionConfig } from '../../types';

function normalizeUrl(url: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `file:${url}`;
}

export class LibSQLAdapter extends BaseSqlAdapter {
  private client: Client | null = null;
  private tables: TableInfo[] | null = null;

  constructor(private readonly config: LibSQLConnectionConfig) {
    super();
  }

  async connect(): Promise<void> {
    if (this.client) return;

    const libsql = await loadDriver<typeof import('@libsql/client')>(
      '@libsql/client'
    );
    let client: Client | null = null;

    try {
      client = libsql.createClient({
        url: normalizeUrl(this.config.url),
        ...(this.config.authToken
          ? { authToken: this.config.authToken }
          : {}),
      });
      await client.execute('SELECT 1');
      await client.execute('PRAGMA foreign_keys = ON');
      this.client = client;
      this.connected = true;
    } catch (error) {
      client?.close();
      this.client = null;
      throw new ConnectionError(
        `Failed to connect to libSQL: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async disconnect(): Promise<void> {
    if (!this.client) return;
    this.client.close();
    this.client = null;
    this.tables = null;
    this.connected = false;
  }

  async listTables(): Promise<TableInfo[]> {
    if (this.tables) return this.tables;

    try {
      this.tables = await listSqliteTables(this.createSqliteQuery());
      return this.tables;
    } catch (error) {
      throw new QueryError(
        `Failed to list tables: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async getTable(name: string): Promise<TableInfo | null> {
    try {
      return await getSqliteTable(this.createSqliteQuery(), name);
    } catch (error) {
      throw new QueryError(
        `Failed to get table info: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async executeRaw(query: string): Promise<RawQueryResult> {
    try {
      const result = await this.execute(query);
      this.tables = null;

      return {
        data: result.rows,
        rowCount: result.rowCount,
        ...(result.fields && result.fields.length > 0
          ? { fields: result.fields }
          : {}),
      };
    } catch (error) {
      throw new QueryError(
        `Failed to execute query: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  getCapabilities(): AdapterCapabilities {
    return {
      rawQueries: true,
      transactions: true,
      schemas: false,
      foreignKeys: true,
      fullTextSearch: true,
    };
  }

  protected getDialect(): SqlDialect {
    return libsqlDialect;
  }

  protected async execute(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlExecution> {
    const result = await this.getClient().execute({
      sql,
      args: params as InValue[],
    });
    const rows = result.rows.map((row) =>
      normalizeRow(row as Record<string, unknown>)
    );

    return {
      rows,
      rowCount: rows.length > 0 ? rows.length : result.rowsAffected,
      fields: result.columns.length > 0 ? [...result.columns] : undefined,
      lastInsertId: normalizeBigInt(result.lastInsertRowid),
    };
  }

  protected onDataChanged(): void {
    this.tables = null;
  }

  protected qualify(name: string): string {
    return libsqlDialect.quote(name);
  }

  private createSqliteQuery(): SqliteQuery {
    return async <T>(sql: string, params: unknown[] = []) => {
      const result = await this.getClient().execute({
        sql,
        args: params as InValue[],
      });
      return result.rows.map((row) =>
        normalizeRow(row as Record<string, unknown>)
      ) as T[];
    };
  }

  private getClient(): Client {
    if (!this.client) {
      throw new ConnectionError('libSQL connection is not established');
    }
    return this.client;
  }
}
