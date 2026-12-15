import type Database from 'better-sqlite3';
import { loadDriver } from './load-driver';

import { BaseAdapter } from './base';
import { ConnectionError, QueryError, NotFoundError } from './errors';
import type {
  AdapterCapabilities,
  QueryOptions,
  QueryResult,
  TableInfo,
  ColumnInfo,
  RawQueryResult,
} from './types';
import type { SQLiteConnectionConfig } from '../types/index';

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
      this.connected = true;
    } catch (error) {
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

  private getDb(): Database.Database {
    if (!this.db) {
      throw new ConnectionError('Database not connected');
    }
    return this.db;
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
      const tableExists = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
        .get(name) as { name: string } | undefined;

      if (!tableExists) {
        return null;
      }

      const columns = db
        .prepare(`PRAGMA table_info(${name})`)
        .all() as {
          cid: number;
          name: string;
          type: string;
          notnull: number;
          dflt_value: string | null;
          pk: number;
        }[];

      const columnInfos: ColumnInfo[] = columns.map((col) => ({
        name: col.name,
        type: col.type || 'TEXT',
        nullable: col.notnull === 0,
        primaryKey: col.pk > 0,
        defaultValue: col.dflt_value,
      }));

      const primaryKeys = columns.filter((col) => col.pk > 0).map((col) => col.name);

      const countResult = db
        .prepare(`SELECT COUNT(*) as count FROM ${name}`)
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

  async getRecords(table: string, options?: QueryOptions): Promise<QueryResult> {
    const db = this.getDb();
    const defaults = this.getDefaultQueryOptions();
    const limit = options?.limit ?? defaults.limit;
    const offset = options?.offset ?? defaults.offset;

    try {
      let query = `SELECT * FROM ${table}`;
      const params: unknown[] = [];

      if (options?.filter && options.filter.length > 0) {
        const conditions = options.filter.map((f) => {
          switch (f.operator) {
            case 'eq':
              params.push(f.value);
              return `${f.field} = ?`;
            case 'neq':
              params.push(f.value);
              return `${f.field} != ?`;
            case 'gt':
              params.push(f.value);
              return `${f.field} > ?`;
            case 'gte':
              params.push(f.value);
              return `${f.field} >= ?`;
            case 'lt':
              params.push(f.value);
              return `${f.field} < ?`;
            case 'lte':
              params.push(f.value);
              return `${f.field} <= ?`;
            case 'like':
              params.push(f.value);
              return `${f.field} LIKE ?`;
            case 'in':
              const placeholders = (f.value as unknown[]).map(() => '?').join(',');
              params.push(...(f.value as unknown[]));
              return `${f.field} IN (${placeholders})`;
            case 'is_null':
              return `${f.field} IS NULL`;
            case 'is_not_null':
              return `${f.field} IS NOT NULL`;
            default:
              return '1=1';
          }
        });
        query += ` WHERE ${conditions.join(' AND ')}`;
      }

      if (options?.sort && options.sort.length > 0) {
        const orderBy = options.sort
          .map((s) => `${s.field} ${s.direction.toUpperCase()}`)
          .join(', ');
        query += ` ORDER BY ${orderBy}`;
      }

      query += ` LIMIT ? OFFSET ?`;
      params.push(limit, offset);

      const data = db.prepare(query).all(...params) as Record<string, unknown>[];

      const countQuery = options?.filter && options.filter.length > 0
        ? `SELECT COUNT(*) as count FROM ${table} WHERE ${query.split('WHERE')[1].split('LIMIT')[0].trim()}`
        : `SELECT COUNT(*) as count FROM ${table}`;

      const countParams = options?.filter && options.filter.length > 0
        ? params.slice(0, -2)
        : [];

      const countResult = db.prepare(countQuery).get(...countParams) as { count: number };

      return {
        data,
        total: countResult.count,
        limit,
        offset,
      };
    } catch (error) {
      throw new QueryError(
        `Failed to get records: ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async getRecordById(
    table: string,
    id: unknown
  ): Promise<Record<string, unknown> | null> {
    const db = this.getDb();
    const tableInfo = await this.getTable(table);

    if (!tableInfo) {
      throw new Error(`Table "${table}" not found`);
    }

    const primaryKey = this.findPrimaryKey(tableInfo);
    if (!primaryKey) {
      throw new Error(`No primary key found for table "${table}"`);
    }

    try {
      const record = db
        .prepare(`SELECT * FROM ${table} WHERE ${primaryKey} = ?`)
        .get(id) as Record<string, unknown> | undefined;

      return record || null;
    } catch (error) {
      throw new QueryError(
        `Failed to get record: ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async insertRecord(
    table: string,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const db = this.getDb();
    const columns = Object.keys(data);
    const placeholders = columns.map(() => '?').join(', ');
    const values = Object.values(data);

    try {
      const result = db
        .prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`)
        .run(...values);

      const tableInfo = await this.getTable(table);
      const primaryKey = this.findPrimaryKey(tableInfo as TableInfo);

      if (primaryKey) {
        const insertedRecord = await this.getRecordById(table, result.lastInsertRowid);
        if (insertedRecord) {
          return insertedRecord;
        }
      }

      return data;
    } catch (error) {
      throw new QueryError(
        `Failed to insert record: ${error instanceof Error ? error.message : 'Unknown error'}`,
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
    const tableInfo = await this.getTable(table);

    if (!tableInfo) {
      throw new Error(`Table "${table}" not found`);
    }

    const primaryKey = this.findPrimaryKey(tableInfo);
    if (!primaryKey) {
      throw new Error(`No primary key found for table "${table}"`);
    }

    const columns = Object.keys(data);
    const setClause = columns.map((col) => `${col} = ?`).join(', ');
    const values = [...Object.values(data), id];

    try {
      const result = db
        .prepare(`UPDATE ${table} SET ${setClause} WHERE ${primaryKey} = ?`)
        .run(...values);

      if (result.changes === 0) {
        throw new NotFoundError(table, id);
      }

      const updatedRecord = await this.getRecordById(table, id);
      if (!updatedRecord) {
        throw new NotFoundError(table, id);
      }

      return updatedRecord;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw new QueryError(
        `Failed to update record: ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async deleteRecord(table: string, id: unknown): Promise<void> {
    const db = this.getDb();
    const tableInfo = await this.getTable(table);

    if (!tableInfo) {
      throw new Error(`Table "${table}" not found`);
    }

    const primaryKey = this.findPrimaryKey(tableInfo);
    if (!primaryKey) {
      throw new Error(`No primary key found for table "${table}"`);
    }

    try {
      const result = db
        .prepare(`DELETE FROM ${table} WHERE ${primaryKey} = ?`)
        .run(id);

      if (result.changes === 0) {
        throw new NotFoundError(table, id);
      }
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw new QueryError(
        `Failed to delete record: ${error instanceof Error ? error.message : 'Unknown error'}`,
        error
      );
    }
  }

  async executeRaw(query: string): Promise<RawQueryResult> {
    const db = this.getDb();

    try {
      const isSelect = query.trim().toUpperCase().startsWith('SELECT');

      if (isSelect) {
        const data = db.prepare(query).all() as Record<string, unknown>[];
        const fields = data.length > 0 ? Object.keys(data[0]) : undefined;

        return {
          data,
          rowCount: data.length,
          fields,
        };
      } else {
        const result = db.prepare(query).run();
        return {
          data: [],
          rowCount: result.changes,
        };
      }
    } catch (error) {
      throw new QueryError(
        `Failed to execute raw query: ${error instanceof Error ? error.message : 'Unknown error'}`,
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
}