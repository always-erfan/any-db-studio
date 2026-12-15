import type Database from 'better-sqlite3';
import { loadDriver } from './load-driver';

import { BaseAdapter } from './base';
import {
  ConnectionError,
  NotFoundError,
  QueryError,
  TableNotFoundError,
} from './errors';
import {
  buildFilters,
  buildKeyFilters,
  buildOrderBy,
  sqliteDialect,
} from './sql/utils';
import type {
  AdapterCapabilities,
  QueryOptions,
  QueryResult,
  TableInfo,
  ColumnInfo,
  RawQueryResult,
} from './types';
import type { SQLiteConnectionConfig } from '../types/index';

interface SQLiteColumnRow {
  cid: number;
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
}

interface SQLiteForeignKeyRow {
  table: string;
  from: string;
  to: string;
}

export class SQLiteAdapter extends BaseAdapter {
  private db: Database.Database | null = null;
  private config: SQLiteConnectionConfig;

  constructor(connection: SQLiteConnectionConfig) {
    super();
    this.config = connection;
  }

  async connect(): Promise<void> {
    if (this.db) return;

    const Driver = await loadDriver<typeof Database>('better-sqlite3');

    try {
      this.db = new Driver(this.config.filename);
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('foreign_keys = ON');
      this.connected = true;
    } catch (error) {
      this.db = null;
      throw new ConnectionError(
        `Failed to connect to SQLite database: ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async disconnect(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.connected = false;
    }
  }

  async listTables(): Promise<TableInfo[]> {
    const db = this.getDb();

    try {
      const tables = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
        .all() as { name: string }[];

      const tableInfos: TableInfo[] = [];

      for (const table of tables) {
        const tableInfo = await this.getTable(table.name);
        if (tableInfo) {
          tableInfos.push(tableInfo);
        }
      }

      return tableInfos;
    } catch (error) {
      throw new QueryError(
        `Failed to list tables: ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async getTable(name: string): Promise<TableInfo | null> {
    const db = this.getDb();

    try {
      const exists = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name = ?"
        )
        .get(name) as { name: string } | undefined;

      if (!exists) {
        return null;
      }

      const quotedName = sqliteDialect.quote(name);
      const columns = db
        .prepare(`PRAGMA table_info(${quotedName})`)
        .all() as SQLiteColumnRow[];

      const foreignKeys = db
        .prepare(`PRAGMA foreign_key_list(${quotedName})`)
        .all() as SQLiteForeignKeyRow[];

      const foreignKeysByColumn = new Map<string, { table: string; column: string }>();
      for (const foreignKey of foreignKeys) {
        foreignKeysByColumn.set(foreignKey.from, {
          table: foreignKey.table,
          column: foreignKey.to,
        });
      }

      const columnInfos: ColumnInfo[] = columns.map((col) => ({
        name: col.name,
        type: col.type || 'TEXT',
        nullable: col.notnull === 0,
        primaryKey: col.pk > 0,
        defaultValue: col.dflt_value,
        foreignKey: foreignKeysByColumn.get(col.name),
      }));

      const primaryKeys = columns
        .filter((col) => col.pk > 0)
        .map((col) => col.name);

      const countResult = db
        .prepare(`SELECT COUNT(*) AS count FROM ${quotedName}`)
        .get() as { count: number };

      return {
        name,
        columns: columnInfos,
        rowCount: countResult.count,
        primaryKeys,
      };
    } catch (error) {
      throw new QueryError(
        `Failed to get table info: ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async getRecords(table: string, options: QueryOptions = {}): Promise<QueryResult> {
    const db = this.getDb();
    const target = sqliteDialect.quote(table);
    const defaults = this.getDefaultQueryOptions();
    const limit = options.limit ?? defaults.limit;
    const offset = options.offset ?? defaults.offset;

    const where = buildFilters(sqliteDialect, options);
    const orderBy = buildOrderBy(sqliteDialect, options.sort);
    const limitPlaceholder = sqliteDialect.placeholder(0);

    try {
      const data = db
        .prepare(
          `SELECT * FROM ${target}${where.sql}${orderBy} LIMIT ${limitPlaceholder} OFFSET ${limitPlaceholder}`
        )
        .all(...where.params, limit, offset) as Record<string, unknown>[];

      const countResult = db
        .prepare(`SELECT COUNT(*) AS count FROM ${target}${where.sql}`)
        .get(...where.params) as { count: number };

      return {
        data,
        total: countResult.count,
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

  async getRecordById(
    table: string,
    id: unknown
  ): Promise<Record<string, unknown> | null> {
    const db = this.getDb();
    const info = this.requireTable(await this.getTable(table), table);
    const where = buildFilters(sqliteDialect, {
      filter: buildKeyFilters(info, id),
    });

    try {
      const record = db
        .prepare(
          `SELECT * FROM ${sqliteDialect.quote(table)}${where.sql} LIMIT 1`
        )
        .get(...where.params) as Record<string, unknown> | undefined;

      return record ?? null;
    } catch (error) {
      throw new QueryError(
        `Failed to read record from "${table}": ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async insertRecord(
    table: string,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const db = this.getDb();
    const info = this.requireTable(await this.getTable(table), table);
    const target = sqliteDialect.quote(table);
    const columns = Object.keys(data);

    const statement =
      columns.length === 0
        ? `INSERT INTO ${target} DEFAULT VALUES`
        : `INSERT INTO ${target} (${columns
            .map((column) => sqliteDialect.quote(column))
            .join(', ')}) VALUES (${columns
            .map(() => sqliteDialect.placeholder(0))
            .join(', ')})`;

    try {
      const result = db.prepare(statement).run(...Object.values(data));

      let id: unknown;
      if (info.primaryKeys.length > 1) {
        const compositeKey = Object.fromEntries(
          info.primaryKeys.map((key) => [key, data[key]])
        );
        if (Object.values(compositeKey).every((value) => value !== undefined)) {
          id = compositeKey;
        }
      } else if (info.primaryKeys.length === 1) {
        id = data[info.primaryKeys[0]] ?? result.lastInsertRowid;
      }

      if (id !== undefined) {
        const inserted = await this.getRecordById(table, id);
        if (inserted) return inserted;
      }

      return data;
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
    const db = this.getDb();
    const info = this.requireTable(await this.getTable(table), table);
    const columns = Object.keys(data);

    if (columns.length === 0) {
      const existing = await this.getRecordById(table, id);
      if (!existing) throw new NotFoundError(table, id);
      return existing;
    }

    const assignments = columns.map(
      (column) => `${sqliteDialect.quote(column)} = ${sqliteDialect.placeholder(0)}`
    );
    const where = buildFilters(sqliteDialect, {
      filter: buildKeyFilters(info, id),
    });

    try {
      const result = db
        .prepare(
          `UPDATE ${sqliteDialect.quote(table)} SET ${assignments.join(
            ', '
          )}${where.sql}`
        )
        .run(...Object.values(data), ...where.params);

      if (result.changes === 0) {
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
        `Failed to update record in "${table}": ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async deleteRecord(table: string, id: unknown): Promise<void> {
    const db = this.getDb();
    const info = this.requireTable(await this.getTable(table), table);
    const where = buildFilters(sqliteDialect, {
      filter: buildKeyFilters(info, id),
    });

    try {
      const result = db
        .prepare(`DELETE FROM ${sqliteDialect.quote(table)}${where.sql}`)
        .run(...where.params);

      if (result.changes === 0) {
        throw new NotFoundError(table, id);
      }
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      throw new QueryError(
        `Failed to delete record from "${table}": ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async executeRaw(query: string): Promise<RawQueryResult> {
    const db = this.getDb();

    try {
      const statement = db.prepare(query);

      if (statement.reader) {
        const data = statement.all() as Record<string, unknown>[];
        const fields =
          data.length > 0
            ? Object.keys(data[0])
            : statement.columns().map((column) => column.name);

        return {
          data,
          rowCount: data.length,
          fields,
        };
      }

      const result = statement.run();
      return {
        data: [],
        rowCount: result.changes,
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
      schemas: false,
      foreignKeys: true,
      fullTextSearch: true,
    };
  }

  private getDb(): Database.Database {
    if (!this.db) {
      throw new ConnectionError('SQLite connection is not established');
    }
    return this.db;
  }

  private requireTable(info: TableInfo | null, name: string): TableInfo {
    if (!info) throw new TableNotFoundError(name);
    return info;
  }
}
