import type Database from 'better-sqlite3';
import { loadDriver } from '../load-driver';
import { ConnectionError, QueryError } from '../errors';
import { BaseSqlAdapter } from '../sql/adapter';
import type { SqlExecution } from '../sql/executor';
import { sqliteDialect, type SqlDialect } from '../sql/utils';
import type {
  AdapterCapabilities,
  RawQueryResult,
  TableInfo,
} from '../types';
import type { SQLiteConnectionConfig } from '../../types';
import {
  getSqliteTable,
  listSqliteTables,
  type SqliteQuery,
} from './introspection';

function createSqliteQuery(db: Database.Database): SqliteQuery {
  return async <T>(sql: string, params: unknown[] = []) =>
    db.prepare(sql).all(...params) as T[];
}

export class SQLiteAdapter extends BaseSqlAdapter {
  private db: Database.Database | null = null;

  constructor(private readonly config: SQLiteConnectionConfig) {
    super();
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
        `Failed to connect to SQLite database: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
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
      return await listSqliteTables(createSqliteQuery(db));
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
    const db = this.getDb();

    try {
      return await getSqliteTable(createSqliteQuery(db), name);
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
    return sqliteDialect;
  }

  protected async execute(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlExecution> {
    const db = this.getDb();
    const statement = db.prepare(sql);

    if (statement.reader) {
      const rows = statement.all(...params) as Record<string, unknown>[];
      const fields =
        rows.length > 0
          ? Object.keys(rows[0])
          : statement.columns().map((column) => column.name);
      return { rows, rowCount: rows.length, fields };
    }

    const result = statement.run(...params);
    return {
      rows: [],
      rowCount: result.changes,
      lastInsertId: result.lastInsertRowid,
    };
  }

  protected qualify(name: string): string {
    return sqliteDialect.quote(name);
  }

  private getDb(): Database.Database {
    if (!this.db) {
      throw new ConnectionError('SQLite connection is not established');
    }
    return this.db;
  }
}
