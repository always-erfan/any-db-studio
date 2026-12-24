import type {
  FieldPacket,
  Pool,
  PoolOptions,
  ResultSetHeader,
} from 'mysql2/promise';
import { loadDriver } from '../load-driver';
import { ConnectionError, QueryError } from '../errors';
import { BaseSqlAdapter } from '../sql/adapter';
import type { SqlExecution } from '../sql/executor';
import { mysqlDialect, type SqlDialect } from '../sql/utils';
import { introspectTables } from './introspection';
import type {
  AdapterCapabilities,
  RawQueryResult,
  TableInfo,
} from '../types';
import type { MySQLConnectionConfig } from '../../types';

export class MySQLAdapter extends BaseSqlAdapter {
  private pool: Pool | null = null;
  private tables: TableInfo[] | null = null;

  constructor(private readonly config: MySQLConnectionConfig) {
    super();
  }

  async connect(): Promise<void> {
    if (this.pool) return;

    const mysql = await loadDriver<typeof import('mysql2/promise')>(
      'mysql2/promise'
    );

    try {
      this.pool = mysql.createPool(this.buildPoolConfig());
      await this.pool.query('SELECT 1');
      this.connected = true;
    } catch (error) {
      await this.pool?.end().catch(() => undefined);
      this.pool = null;
      throw new ConnectionError(
        `Failed to connect to MySQL: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async disconnect(): Promise<void> {
    if (!this.pool) return;
    await this.pool.end();
    this.pool = null;
    this.tables = null;
    this.connected = false;
  }

  async listTables(): Promise<TableInfo[]> {
    if (this.tables) return this.tables;

    try {
      this.tables = await introspectTables(this.getPool(), this.config.database);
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
      const [result, fields] = await this.getPool().query(query);
      this.tables = null;

      if (Array.isArray(result)) {
        const rows = result as Record<string, unknown>[];
        return {
          data: rows,
          rowCount: rows.length,
          fields: Array.isArray(fields)
            ? (fields as FieldPacket[]).map((field) => field.name)
            : undefined,
        };
      }

      const header = result as ResultSetHeader;
      return {
        data: [],
        rowCount: header.affectedRows ?? 0,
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
    return mysqlDialect;
  }

  protected async execute(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlExecution> {
    const [result, fields] = await this.getPool().query(sql, params);

    if (Array.isArray(result)) {
      const rows = result as Record<string, unknown>[];
      return {
        rows,
        rowCount: rows.length,
        fields: Array.isArray(fields)
          ? (fields as FieldPacket[]).map((field) => field.name)
          : undefined,
      };
    }

    const header = result as ResultSetHeader;
    return {
      rows: [],
      rowCount: header.affectedRows ?? 0,
      lastInsertId: header.insertId,
    };
  }

  protected onDataChanged(): void {
    this.tables = null;
  }

  protected qualify(name: string): string {
    const { schema, table } = this.splitName(name);
    return `${mysqlDialect.quote(schema)}.${mysqlDialect.quote(table)}`;
  }

  private buildPoolConfig(): PoolOptions {
    return {
      host: this.config.host,
      port: this.config.port ?? 3306,
      database: this.config.database,
      user: this.config.user,
      password: this.config.password,
      connectionLimit: this.config.maxConnections ?? 5,
      waitForConnections: true,
      connectTimeout: 10_000,
      ssl: this.config.ssl ? {} : undefined,
      allowPublicKeyRetrieval: this.config.allowPublicKeyRetrieval ?? true,
    };
  }

  private getPool(): Pool {
    if (!this.pool) {
      throw new ConnectionError('MySQL connection is not established');
    }
    return this.pool;
  }

  private splitName(name: string): { schema: string; table: string } {
    const parts = name.split('.');
    if (parts.length === 2) return { schema: parts[0], table: parts[1] };
    return { schema: this.config.database, table: name };
  }
}
