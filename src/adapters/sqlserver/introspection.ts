import { assembleTables } from '../sql/introspection';
import type { TableInfo } from '../types';

export type SqlServerQuery = <T>(sql: string) => Promise<T[]>;

interface TableRow {
  schema: string;
  name: string;
  row_estimate: string | number | null;
}

interface ColumnRow {
  schema: string;
  table: string;
  name: string;
  type: string;
  is_nullable: 'YES' | 'NO';
  column_default: string | null;
}

interface KeyRow {
  schema: string;
  table: string;
  column: string;
}

interface ForeignKeyRow extends KeyRow {
  foreign_schema: string;
  foreign_table: string;
  foreign_column: string;
}

const TABLES_QUERY = `
  SELECT s.name AS [schema],
         t.name AS [name],
         SUM(p.rows) AS [row_estimate]
  FROM sys.tables t
  JOIN sys.schemas s ON t.schema_id = s.schema_id
  LEFT JOIN sys.partitions p
    ON p.object_id = t.object_id AND p.index_id IN (0, 1)
  WHERE t.is_ms_shipped = 0
  GROUP BY s.name, t.name
  ORDER BY s.name, t.name
`;

const COLUMNS_QUERY = `
  SELECT c.TABLE_SCHEMA AS [schema],
         c.TABLE_NAME AS [table],
         c.COLUMN_NAME AS [name],
         c.DATA_TYPE AS [type],
         c.IS_NULLABLE AS is_nullable,
         c.COLUMN_DEFAULT AS column_default
  FROM INFORMATION_SCHEMA.COLUMNS c
  JOIN INFORMATION_SCHEMA.TABLES t
    ON t.TABLE_SCHEMA = c.TABLE_SCHEMA
   AND t.TABLE_NAME = c.TABLE_NAME
  WHERE t.TABLE_TYPE = 'BASE TABLE'
  ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION
`;

const PRIMARY_KEYS_QUERY = `
  SELECT tc.TABLE_SCHEMA AS [schema],
         tc.TABLE_NAME AS [table],
         kcu.COLUMN_NAME AS [column]
  FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
  JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
    ON kcu.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
   AND kcu.TABLE_SCHEMA = tc.TABLE_SCHEMA
  WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
  ORDER BY tc.TABLE_SCHEMA, tc.TABLE_NAME, kcu.ORDINAL_POSITION
`;

const FOREIGN_KEYS_QUERY = `
  SELECT OBJECT_SCHEMA_NAME(fk.parent_object_id) AS [schema],
         OBJECT_NAME(fk.parent_object_id) AS [table],
         pc.name AS [column],
         OBJECT_SCHEMA_NAME(fk.referenced_object_id) AS foreign_schema,
         OBJECT_NAME(fk.referenced_object_id) AS foreign_table,
         rc.name AS foreign_column
  FROM sys.foreign_keys fk
  JOIN sys.foreign_key_columns fkc
    ON fkc.constraint_object_id = fk.object_id
  JOIN sys.columns pc
    ON pc.object_id = fkc.parent_object_id
   AND pc.column_id = fkc.parent_column_id
  JOIN sys.columns rc
    ON rc.object_id = fkc.referenced_object_id
   AND rc.column_id = fkc.referenced_column_id
  ORDER BY fk.name, fkc.constraint_column_id
`;

export async function introspectTables(
  query: SqlServerQuery
): Promise<TableInfo[]> {
  const [tables, columns, primaryKeys, foreignKeys] = await Promise.all([
    query<TableRow>(TABLES_QUERY),
    query<ColumnRow>(COLUMNS_QUERY),
    query<KeyRow>(PRIMARY_KEYS_QUERY),
    query<ForeignKeyRow>(FOREIGN_KEYS_QUERY),
  ]);

  return assembleTables({
    tables: tables.map((row) => ({
      schema: row.schema,
      name: row.name,
      rowEstimate:
        row.row_estimate === null ? Number.NaN : Number(row.row_estimate),
    })),
    columns: columns.map((row) => ({
      schema: row.schema,
      table: row.table,
      name: row.name,
      type: row.type,
      nullable: row.is_nullable === 'YES',
      defaultValue: row.column_default,
    })),
    primaryKeys: primaryKeys.map((row) => ({
      schema: row.schema,
      table: row.table,
      column: row.column,
    })),
    foreignKeys: foreignKeys.map((row) => ({
      schema: row.schema,
      table: row.table,
      column: row.column,
      foreignSchema: row.foreign_schema,
      foreignTable: row.foreign_table,
      foreignColumn: row.foreign_column,
    })),
  });
}
