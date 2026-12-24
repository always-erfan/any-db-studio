import { sqliteDialect } from '../sql/utils';
import type { ColumnInfo, TableInfo } from '../types';

export type SqliteQuery = <T>(
  sql: string,
  params?: unknown[]
) => Promise<T[]>;

interface SqliteNameRow {
  name: string;
}

interface SqliteColumnRow {
  cid: number;
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
}

interface SqliteForeignKeyRow {
  table: string;
  from: string;
  to: string;
}

interface SqliteCountRow {
  count: number;
}

/**
 * Lists user tables for SQLite-compatible databases (SQLite/libSQL) and
 * returns the same metadata shape as the other SQL adapters.
 */
export async function listSqliteTables(
  query: SqliteQuery
): Promise<TableInfo[]> {
  const tables = await query<SqliteNameRow>(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );

  const tableInfos: TableInfo[] = [];

  for (const table of tables) {
    const tableInfo = await getSqliteTable(query, table.name);
    if (tableInfo) {
      tableInfos.push(tableInfo);
    }
  }

  return tableInfos;
}

export async function getSqliteTable(
  query: SqliteQuery,
  name: string
): Promise<TableInfo | null> {
  const exists = await query<SqliteNameRow>(
    "SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name = ?",
    [name]
  );

  if (exists.length === 0) {
    return null;
  }

  const quotedName = sqliteDialect.quote(name);
  const [columns, foreignKeys, countRows] = await Promise.all([
    query<SqliteColumnRow>(`PRAGMA table_info(${quotedName})`),
    query<SqliteForeignKeyRow>(`PRAGMA foreign_key_list(${quotedName})`),
    query<SqliteCountRow>(`SELECT COUNT(*) AS count FROM ${quotedName}`),
  ]);

  const foreignKeysByColumn = new Map<
    string,
    { table: string; column: string }
  >();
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

  return {
    name,
    columns: columnInfos,
    rowCount: Number(countRows[0]?.count ?? 0),
    primaryKeys,
  };
}
