import type {
  DuckDBConnection,
  DuckDBInstance,
  DuckDBValue,
} from '@duckdb/node-api';
import { loadDriver } from '../load-driver';
import { ConnectionError, QueryError } from '../errors';
import { BaseSqlAdapter } from '../sql/adapter';
import type { SqlExecution } from '../sql/executor';
import { duckdbDialect, type SqlDialect } from '../sql/utils';
import { normalizeRow } from '../sql/values';
import { introspectTables, type DuckDBQuery } from './introspection';
import type {
  AdapterCapabilities,
  RawQueryResult,
  TableInfo,
} from '../types';
import type { DuckDBConnectionConfig } from '../../types';

type DuckdbModule = typeof import('@duckdb/node-api');

export class DuckDBAdapter extends BaseSqlAdapter {
  private duckdb: DuckdbModule | null = null;
  private instance: DuckDBInstance | null = null;
  private connection: DuckDBConnection | null = null;
  private tables: TableInfo[] | null = null;

  constructor(private readonly config: DuckDBConnectionConfig = {}) {
    super();
  }

  async connect(): Promise<void> {
    if (this.connection) return;

    const duckdb = await loadDriver<DuckdbModule>('@duckdb/node-api');
    let instance: DuckDBInstance | null = null;
    let connection: DuckDBConnection | null = null;

    try {
      instance = await duckdb.DuckDBInstance.create(
        this.config.path ?? ':memory:'
      );
      connection = await instance.connect();
      await connection.run('SELECT 1');
      this.duckdb = duckdb;
      this.instance = instance;
      this.connection = connection;
      this.connected = true;
    } catch (error) {
      connection?.closeSync();
      instance?.closeSync();
      this.duckdb = null;
      this.instance = null;
      this.connection = null;
      throw new ConnectionError(
        `Failed to connect to DuckDB: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async disconnect(): Promise<void> {
    if (!this.connection) return;
    this.connection.closeSync();
    this.instance?.closeSync();
    this.connection = null;
    this.instance = null;
    this.duckdb = null;
    this.tables = null;
    this.connected = false;
  }

  async listTables(): Promise<TableInfo[]> {
    if (this.tables) return this.tables;

    try {
      this.tables = await introspectTables(this.createQuery());
      return this.tables;
    } catch (error) {
      throw new QueryError(
        `Failed to introspect database: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async getTable(name: string): Promise<TableInfo | null> {
    const { schema, table } = this.splitName(name);
    const tables = await this.listTables();

    return (
      tables.find((item) => item.schema === schema && item.name === table) ??
      tables.find((item) => item.name === table) ??
      null
    );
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
      schemas: true,
      foreignKeys: true,
      fullTextSearch: true,
    };
  }

  protected getDialect(): SqlDialect {
    return duckdbDialect;
  }

  protected async execute(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlExecution> {
    const duckdb = this.getModule();
    const result = await this.getConnection().run(
      sql,
      params as DuckDBValue[]
    );

    if (result.returnType !== duckdb.ResultReturnType.QUERY_RESULT) {
      const rowCount = result.rowsChanged;
      result.closeSync();
      return { rows: [], rowCount };
    }

    const fields = result.columnNames();
    const rows = (await result.getRowObjectsJS()).map((row) =>
      normalizeRow(row as Record<string, unknown>)
    );
    result.closeSync();

    return { rows, rowCount: rows.length, fields };
  }

  protected onDataChanged(): void {
    this.tables = null;
  }

  protected qualify(name: string): string {
    const { schema, table } = this.splitName(name);
    return `${duckdbDialect.quote(schema)}.${duckdbDialect.quote(table)}`;
  }

  private createQuery(): DuckDBQuery {
    return async <T>(sql: string) => {
      const result = await this.getConnection().run(sql);
      const rows = await result.getRowObjectsJS();
      result.closeSync();
      return rows.map((row) =>
        normalizeRow(row as Record<string, unknown>)
      ) as T[];
    };
  }

  private getModule(): DuckdbModule {
    if (!this.duckdb) {
      throw new ConnectionError('DuckDB connection is not established');
    }
    return this.duckdb;
  }

  private getConnection(): DuckDBConnection {
    if (!this.connection) {
      throw new ConnectionError('DuckDB connection is not established');
    }
    return this.connection;
  }

  private splitName(name: string): { schema: string; table: string } {
    const parts = name.split('.');
    if (parts.length === 2) return { schema: parts[0], table: parts[1] };
    return { schema: this.config.schema ?? 'main', table: name };
  }
}
