import type { Pool, PoolConfig } from 'pg';
import { BaseAdapter } from '../base';
import { loadDriver } from '../load-driver';
import {
  ConnectionError,
  NotFoundError,
  QueryError,
  TableNotFoundError,
} from '../errors';
import { buildFilters, buildKeyFilters, buildOrderBy, postgresDialect } from '../sql/utils';
import { introspectTables } from './introspection';
import type {
  AdapterCapabilities,
  QueryOptions,
  QueryResult,
  RawQueryResult,
  TableInfo,
} from '../types';
import type { PostgresConnectionConfig } from '../../types';

export class PostgreSQLAdapter extends BaseAdapter {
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
        `Failed to connect to PostgreSQL: ${error instanceof Error ? error.message : 'Unknown error'}`,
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
        `Failed to introspect database: ${error instanceof Error ? error.message : 'Unknown error'}`,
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

  async getRecords(table: string, options: QueryOptions = {}): Promise<QueryResult> {
    const pool = this.getPool();
    const defaults = this.getDefaultQueryOptions();
    const limit = options.limit ?? defaults.limit;
    const offset = options.offset ?? defaults.offset;
    const target = this.qualify(table);

    const where = buildFilters(postgresDialect, options);
    const orderBy = buildOrderBy(postgresDialect, options.sort);
    const limitPlaceholder = postgresDialect.placeholder(where.params.length + 1);
    const offsetPlaceholder = postgresDialect.placeholder(where.params.length + 2);

    try {
      const [rows, count] = await Promise.all([
        pool.query(
          `SELECT * FROM ${target}${where.sql}${orderBy} LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
          [...where.params, limit, offset]
        ),
        pool.query(`SELECT COUNT(*) AS count FROM ${target}${where.sql}`, where.params),
      ]);

      return {
        data: rows.rows as Record<string, unknown>[],
        total: Number(count.rows[0]?.count ?? 0),
        limit,
        offset,
      };
    } catch (error) {
      throw new QueryError(
        `Failed to read records from "${table}": ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async getRecordById(table: string, id: unknown): Promise<Record<string, unknown> | null> {
    const info = this.requireTable(await this.getTable(table), table);
    const where = buildFilters(postgresDialect, { filter: buildKeyFilters(info, id) });

    try {
      const result = await this.getPool().query(
        `SELECT * FROM ${this.qualify(table)}${where.sql} LIMIT 1`,
        where.params
      );
      return (result.rows[0] as Record<string, unknown>) ?? null;
    } catch (error) {
      throw new QueryError(
        `Failed to read record from "${table}": ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async insertRecord(table: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const columns = Object.keys(data);
    const target = this.qualify(table);

    const statement =
      columns.length === 0
        ? `INSERT INTO ${target} DEFAULT VALUES RETURNING *`
        : `INSERT INTO ${target} (${columns.map((column) => postgresDialect.quote(column)).join(', ')})
           VALUES (${columns.map((_, index) => postgresDialect.placeholder(index + 1)).join(', ')})
           RETURNING *`;

    try {
      const result = await this.getPool().query(statement, Object.values(data));
      return result.rows[0] as Record<string, unknown>;
    } catch (error) {
      throw new QueryError(
        `Failed to insert record into "${table}": ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async updateRecord(
    table: string,
    id: unknown,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const info = this.requireTable(await this.getTable(table), table);
    const columns = Object.keys(data);

    if (columns.length === 0) {
      const existing = await this.getRecordById(table, id);
      if (!existing) throw new NotFoundError(table, id);
      return existing;
    }

    const assignments = columns.map(
      (column, index) => `${postgresDialect.quote(column)} = ${postgresDialect.placeholder(index + 1)}`
    );

    const where = buildFilters(
      postgresDialect,
      { filter: buildKeyFilters(info, id) },
      columns.length + 1
    );

    try {
      const result = await this.getPool().query(
        `UPDATE ${this.qualify(table)} SET ${assignments.join(', ')}${where.sql} RETURNING *`,
        [...Object.values(data), ...where.params]
      );

      if (result.rowCount === 0) throw new NotFoundError(table, id);
      return result.rows[0] as Record<string, unknown>;
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      throw new QueryError(
        `Failed to update record in "${table}": ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async deleteRecord(table: string, id: unknown): Promise<void> {
    const info = this.requireTable(await this.getTable(table), table);
    const where = buildFilters(postgresDialect, { filter: buildKeyFilters(info, id) });

    try {
      const result = await this.getPool().query(
        `DELETE FROM ${this.qualify(table)}${where.sql}`,
        where.params
      );
      if (result.rowCount === 0) throw new NotFoundError(table, id);
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      throw new QueryError(
        `Failed to delete record from "${table}": ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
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
        `Failed to execute query: ${error instanceof Error ? error.message : 'Unknown error'}`,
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

  private buildPoolConfig(): PoolConfig {
    const ssl = typeof this.config.ssl === 'boolean'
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
    if (!this.pool) throw new ConnectionError('PostgreSQL connection is not established');
    return this.pool;
  }

  private splitName(name: string): { schema: string; table: string } {
    const parts = name.split('.');
    if (parts.length === 2) return { schema: parts[0], table: parts[1] };
    return { schema: this.config.schema ?? 'public', table: name };
  }

  private qualify(name: string): string {
    const { schema, table } = this.splitName(name);
    return `${postgresDialect.quote(schema)}.${postgresDialect.quote(table)}`;
  }

  private requireTable(info: TableInfo | null, name: string): TableInfo {
    if (!info) throw new TableNotFoundError(name);
    return info;
  }
}