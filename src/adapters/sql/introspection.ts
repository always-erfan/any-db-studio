import type { ColumnInfo, TableInfo } from '../types';

export interface IntrospectionTableRow {
  schema: string;
  name: string;
  rowEstimate: number;
}

export interface IntrospectionColumnRow {
  schema: string;
  table: string;
  name: string;
  type: string;
  nullable: boolean;
  defaultValue?: unknown;
}

export interface IntrospectionKeyRow {
  schema: string;
  table: string;
  column: string;
}

export interface IntrospectionForeignKeyRow extends IntrospectionKeyRow {
  foreignSchema: string;
  foreignTable: string;
  foreignColumn: string;
}

/**
 * Turns flattened information_schema rows into the adapter-agnostic table
 * metadata returned by `listTables()`.
 */
export function assembleTables(input: {
  tables: IntrospectionTableRow[];
  columns: IntrospectionColumnRow[];
  primaryKeys: IntrospectionKeyRow[];
  foreignKeys: IntrospectionForeignKeyRow[];
}): TableInfo[] {
  const columnsByTable = new Map<string, ColumnInfo[]>();
  const primaryKeysByTable = new Map<string, string[]>();
  const foreignKeysByColumn = new Map<
    string,
    { table: string; column: string }
  >();

  for (const row of input.foreignKeys) {
    foreignKeysByColumn.set(
      `${row.schema}.${row.table}.${row.column}`,
      {
        table: `${row.foreignSchema}.${row.foreignTable}`,
        column: row.foreignColumn,
      }
    );
  }

  for (const row of input.columns) {
    const key = `${row.schema}.${row.table}`;
    const list = columnsByTable.get(key) ?? [];

    list.push({
      name: row.name,
      type: row.type,
      nullable: row.nullable,
      primaryKey: false,
      defaultValue: row.defaultValue,
      foreignKey: foreignKeysByColumn.get(`${key}.${row.name}`),
    });

    columnsByTable.set(key, list);
  }

  for (const row of input.primaryKeys) {
    const key = `${row.schema}.${row.table}`;
    const list = primaryKeysByTable.get(key) ?? [];
    list.push(row.column);
    primaryKeysByTable.set(key, list);
  }

  return input.tables.map((row) => {
    const key = `${row.schema}.${row.name}`;
    const columns = columnsByTable.get(key) ?? [];
    const primaryKeys = primaryKeysByTable.get(key) ?? [];

    for (const column of columns) {
      column.primaryKey = primaryKeys.includes(column.name);
    }

    return {
      name: row.name,
      schema: row.schema,
      columns,
      primaryKeys,
      rowCount:
        Number.isFinite(row.rowEstimate) && row.rowEstimate >= 0
          ? row.rowEstimate
          : undefined,
      rowCountIsEstimate: true,
    };
  });
}
