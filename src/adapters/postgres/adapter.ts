import type { Pool, PoolConfig } from 'pg';
import { loadDriver } from '../load-driver';
import { ConnectionError, QueryError } from '../errors';
import { BaseSqlAdapter } from '../sql/adapter';
import type { SqlExecution } from '../sql/executor';
import { postgresDialect, type SqlDialect } from '../sql/utils';
import { introspectTables } from './introspection';
import type {
  AdapterCapabilities,
  RawQueryResult,
  TableInfo,
} from '../types';
import type { PostgresConnectionConfig } from '../../types';

export class PostgreSQLAdapter extends BaseSqlAdapter {
  private pool: Pool | null = null;
  private tables: TableInfo[] | null = null;

  constructor(private readonly config: PostgresConnectionConfig) {
    super();
  }

  async connect(): Promise<void> {
    if (this.pool) return;

    const pg = await loadDriver<typeof import('pg')>('pg');

    try {
      this.pool = new pg.Pool(this.buildPoolConfig());
      await this.pool.query('SELECT 1');
      this.connected = true;
    } catch (error) {
      this.pool = null;
      throw new ConnectionError(
        `Failed to connect to PostgreSQL: ${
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
      this.tables = await introspectTables(this.getPool());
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
      const result = await this.getPool().query(query);
      const statements = Array.isArray(result) ? result : [result];
      const last = statements[statements.length - 1];

      this.tables = null;

      const rows = (last?.rows ?? []) as Record<string, unknown>[];

      return {
        data: rows,
        rowCount: last?.rowCount ?? rows.length,
        fields: last?.fields?.map((field: { name: string }) => field.name),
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
    return postgresDialect;
  }

  protected async execute(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlExecution> {
    const result = await this.getPool().query(sql, params);
    return {
      rows: result.rows as Record<string, unknown>[],
      rowCount: result.rowCount ?? result.rows.length,
      fields: result.fields?.map((field) => field.name),
    };
  }

  protected qualify(name: string): string {
    const { schema, table } = this.splitName(name);
    return `${postgresDialect.quote(schema)}.${postgresDialect.quote(table)}`;
  }

  private buildPoolConfig(): PoolConfig {
    const ssl =
      typeof this.config.ssl === 'boolean'
        ? this.config.ssl
        : this.config.ssl ?? undefined;

    const base: PoolConfig = {
      max: this.config.maxConnections ?? 5,
      ssl: ssl as PoolConfig['ssl'],
    };

    if (this.config.connectionString) {
      return { ...base, connectionString: this.config.connectionString };
    }

    return {
      ...base,
      host: this.config.host,
      port: this.config.port ?? 5432,
      database: this.config.database,
      user: this.config.user,
      password: this.config.password,
    };
  }

  private getPool(): Pool {
    if (!this.pool) {
      throw new ConnectionError('PostgreSQL connection is not established');
    }
    return this.pool;
  }

  private splitName(name: string): { schema: string; table: string } {
    const parts = name.split('.');
    if (parts.length === 2) return { schema: parts[0], table: parts[1] };
    return { schema: this.config.schema ?? 'public', table: name };
  }
}
