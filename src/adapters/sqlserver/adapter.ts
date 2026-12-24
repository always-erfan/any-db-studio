import type {
  config as MssqlConfig,
  ConnectionPool,
  IResult,
} from 'mssql';
import { loadDriver } from '../load-driver';
import { ConnectionError, QueryError } from '../errors';
import { BaseSqlAdapter } from '../sql/adapter';
import type { SqlExecution } from '../sql/executor';
import { sqlserverDialect, type SqlDialect } from '../sql/utils';
import { introspectTables, type SqlServerQuery } from './introspection';
import type {
  AdapterCapabilities,
  RawQueryResult,
  TableInfo,
} from '../types';
import type { SQLServerConnectionConfig } from '../../types';

function resultRowCount(result: IResult<Record<string, unknown>>): number {
  const rows = result.recordset ?? [];
  if (rows.length > 0) return rows.length;
  return (result.rowsAffected ?? []).reduce(
    (total, count) => total + count,
    0
  );
}

export class SQLServerAdapter extends BaseSqlAdapter {
  private pool: ConnectionPool | null = null;
  private tables: TableInfo[] | null = null;

  constructor(private readonly config: SQLServerConnectionConfig) {
    super();
  }

  async connect(): Promise<void> {
    if (this.pool) return;

    const mssql = await loadDriver<typeof import('mssql')>('mssql');
    let pool: ConnectionPool | null = null;

    try {
      pool = new mssql.ConnectionPool(this.buildPoolConfig());
      await pool.connect();
      await pool.request().query('SELECT 1');
      this.pool = pool;
      this.connected = true;
    } catch (error) {
      await pool?.close().catch(() => undefined);
      this.pool = null;
      throw new ConnectionError(
        `Failed to connect to SQL Server: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async disconnect(): Promise<void> {
    if (!this.pool) return;
    await this.pool.close();
    this.pool = null;
    this.tables = null;
    this.connected = false;
  }

  async listTables(): Promise<TableInfo[]> {
    if (this.tables) return this.tables;

    try {
      const query: SqlServerQuery = async <T>(sql: string) => {
        const result = await this.getPool().request().query(sql);
        return result.recordset as T[];
      };
      this.tables = await introspectTables(query);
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
      const result = await this.getPool()
        .request()
        .query<Record<string, unknown>>(query);
      this.tables = null;

      const rows = (result.recordset ?? []) as Record<string, unknown>[];
      const fields =
        rows.length > 0
          ? Object.keys(rows[0])
          : Object.keys(result.recordset?.columns ?? {});

      return {
        data: rows,
        rowCount: resultRowCount(result),
        ...(fields.length > 0 ? { fields } : {}),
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
    return sqlserverDialect;
  }

  protected async execute(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlExecution> {
    const request = this.getPool().request();

    params.forEach((value, index) => {
      request.input(`p${index + 1}`, value === undefined ? null : value);
    });

    const result = await request.query<Record<string, unknown>>(sql);
    const rows = (result.recordset ?? []) as Record<string, unknown>[];

    return {
      rows,
      rowCount: resultRowCount(result),
      fields:
        rows.length > 0
          ? Object.keys(rows[0])
          : Object.keys(result.recordset?.columns ?? {}),
    };
  }

  protected onDataChanged(): void {
    this.tables = null;
  }

  protected qualify(name: string): string {
    const { schema, table } = this.splitName(name);
    return `${sqlserverDialect.quote(schema)}.${sqlserverDialect.quote(table)}`;
  }

  private buildPoolConfig(): MssqlConfig {
    return {
      server: this.config.host,
      port: this.config.port ?? 1433,
      database: this.config.database,
      user: this.config.user,
      password: this.config.password,
      pool: {
        max: this.config.maxConnections ?? 5,
        min: 0,
        idleTimeoutMillis: 30_000,
      },
      options: {
        encrypt: this.config.encrypt ?? true,
        trustServerCertificate: this.config.trustServerCertificate ?? false,
        instanceName: this.config.instanceName,
        enableArithAbort: true,
      },
    };
  }

  private getPool(): ConnectionPool {
    if (!this.pool) {
      throw new ConnectionError('SQL Server connection is not established');
    }
    return this.pool;
  }

  private splitName(name: string): { schema: string; table: string } {
    const parts = name.split('.');
    if (parts.length === 2) return { schema: parts[0], table: parts[1] };
    return { schema: this.config.schema ?? 'dbo', table: name };
  }
}
