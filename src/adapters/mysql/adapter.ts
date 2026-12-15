import type {
  FieldPacket,
  Pool,
  PoolOptions,
  ResultSetHeader,
} from 'mysql2/promise';
import { BaseAdapter } from '../base';
import { loadDriver } from '../load-driver';
import {
  ConnectionError,
  NotFoundError,
  QueryError,
  TableNotFoundError,
} from '../errors';
import {
  buildFilters,
  buildKeyFilters,
  buildOrderBy,
  mysqlDialect,
} from '../sql/utils';
import { introspectTables } from './introspection';
import type {
  AdapterCapabilities,
  QueryOptions,
  QueryResult,
  RawQueryResult,
  TableInfo,
} from '../types';
import type { MySQLConnectionConfig } from '../../types';

export class MySQLAdapter extends BaseAdapter {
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

  async getRecords(
    table: string,
    options: QueryOptions = {}
  ): Promise<QueryResult> {
    const pool = this.getPool();
    const defaults = this.getDefaultQueryOptions();
    const limit = options.limit ?? defaults.limit;
    const offset = options.offset ?? defaults.offset;
    const target = this.qualify(table);

    const where = buildFilters(mysqlDialect, options);
    const orderBy = buildOrderBy(mysqlDialect, options.sort);
    const placeholder = mysqlDialect.placeholder(0);

    try {
      const [rows] = await pool.query(
        `SELECT * FROM ${target}${where.sql}${orderBy} LIMIT ${placeholder} OFFSET ${placeholder}`,
        [...where.params, limit, offset]
      );

      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS count FROM ${target}${where.sql}`,
        where.params
      );

      const count = (countRows as { count: number | string }[])[0]?.count ?? 0;

      return {
        data: rows as Record<string, unknown>[],
        total: Number(count),
        limit,
        offset,
      };
    } catch (error) {
      throw new QueryError(
        `Failed to read records from "${table}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async getRecordById(
    table: string,
    id: unknown
  ): Promise<Record<string, unknown> | null> {
    const info = this.requireTable(await this.getTable(table), table);
    const where = buildFilters(mysqlDialect, {
      filter: buildKeyFilters(info, id),
    });

    try {
      const [rows] = await this.getPool().query(
        `SELECT * FROM ${this.qualify(table)}${where.sql} LIMIT 1`,
        where.params
      );

      return (rows as Record<string, unknown>[])[0] ?? null;
    } catch (error) {
      throw new QueryError(
        `Failed to read record from "${table}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async insertRecord(
    table: string,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const info = this.requireTable(await this.getTable(table), table);
    const pool = this.getPool();
    const columns = Object.keys(data);
    const target = this.qualify(table);
    const placeholder = mysqlDialect.placeholder(0);

    const statement =
      columns.length === 0
        ? `INSERT INTO ${target} () VALUES ()`
        : `INSERT INTO ${target} (${columns
            .map((column) => mysqlDialect.quote(column))
            .join(', ')}) VALUES (${columns
            .map(() => placeholder)
            .join(', ')})`;

    try {
      const [result] = await pool.query(statement, Object.values(data));
      const header = result as ResultSetHeader;
      this.tables = null;

      let id: unknown;
      if (info.primaryKeys.length > 1) {
        const compositeKey = Object.fromEntries(
          info.primaryKeys.map((key) => [key, data[key]])
        );
        if (Object.values(compositeKey).every((value) => value !== undefined)) {
          id = compositeKey;
        }
      } else if (info.primaryKeys.length === 1) {
        id = data[info.primaryKeys[0]] ?? header.insertId;
      }

      if (id !== undefined && id !== 0) {
        const inserted = await this.getRecordById(table, id);
        if (inserted) return inserted;
      }

      return data;
    } catch (error) {
      throw new QueryError(
        `Failed to insert record into "${table}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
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

    const placeholder = mysqlDialect.placeholder(0);
    const assignments = columns.map(
      (column) => `${mysqlDialect.quote(column)} = ${placeholder}`
    );
    const where = buildFilters(mysqlDialect, {
      filter: buildKeyFilters(info, id),
    });

    try {
      const [result] = await this.getPool().query(
        `UPDATE ${this.qualify(table)} SET ${assignments.join(
          ', '
        )}${where.sql}`,
        [...Object.values(data), ...where.params]
      );

      const header = result as ResultSetHeader;
      this.tables = null;

      if (header.affectedRows === 0) {
        throw new NotFoundError(table, id);
      }

      const updatedRecord = await this.getRecordById(table, id);
      if (!updatedRecord) {
        throw new NotFoundError(table, id);
      }

      return updatedRecord;
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      throw new QueryError(
        `Failed to update record in "${table}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async deleteRecord(table: string, id: unknown): Promise<void> {
    const info = this.requireTable(await this.getTable(table), table);
    const where = buildFilters(mysqlDialect, {
      filter: buildKeyFilters(info, id),
    });

    try {
      const [result] = await this.getPool().query(
        `DELETE FROM ${this.qualify(table)}${where.sql}`,
        where.params
      );

      const header = result as ResultSetHeader;
      this.tables = null;

      if (header.affectedRows === 0) {
        throw new NotFoundError(table, id);
      }
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      throw new QueryError(
        `Failed to delete record from "${table}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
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
      allowPublicKeyRetrieval:
        this.config.allowPublicKeyRetrieval ?? true,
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

  private qualify(name: string): string {
    const { schema, table } = this.splitName(name);
    return `${mysqlDialect.quote(schema)}.${mysqlDialect.quote(table)}`;
  }

  private requireTable(info: TableInfo | null, name: string): TableInfo {
    if (!info) throw new TableNotFoundError(name);
    return info;
  }
}
