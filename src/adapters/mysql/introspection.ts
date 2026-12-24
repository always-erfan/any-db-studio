import type { Pool } from 'mysql2/promise';
import { assembleTables } from '../sql/introspection';
import type { TableInfo } from '../types';

type TableRow = {
  table_schema: string;
  table_name: string;
  row_estimate: string | number | null;
};

type ColumnRow = {
  table_schema: string;
  table_name: string;
  column_name: string;
  data_type: string;
  is_nullable: 'YES' | 'NO';
  column_default: string | null;
};

type KeyRow = {
  table_schema: string;
  table_name: string;
  column_name: string;
};

type ForeignKeyRow = KeyRow & {
  foreign_table_schema: string;
  foreign_table_name: string;
  foreign_column_name: string;
};

const TABLES_QUERY = `
  SELECT TABLE_SCHEMA AS table_schema,
         TABLE_NAME AS table_name,
         TABLE_ROWS AS row_estimate
  FROM information_schema.TABLES
  WHERE TABLE_TYPE = 'BASE TABLE'
    AND TABLE_SCHEMA = ?
  ORDER BY TABLE_NAME
`;

const COLUMNS_QUERY = `
  SELECT TABLE_SCHEMA AS table_schema,
         TABLE_NAME AS table_name,
         COLUMN_NAME AS column_name,
         COLUMN_TYPE AS data_type,
         IS_NULLABLE AS is_nullable,
         COLUMN_DEFAULT AS column_default
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = ?
  ORDER BY TABLE_NAME, ORDINAL_POSITION
`;

const PRIMARY_KEYS_QUERY = `
  SELECT TABLE_SCHEMA AS table_schema,
         TABLE_NAME AS table_name,
         COLUMN_NAME AS column_name
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE CONSTRAINT_NAME = 'PRIMARY'
    AND TABLE_SCHEMA = ?
  ORDER BY TABLE_NAME, ORDINAL_POSITION
`;

const FOREIGN_KEYS_QUERY = `
  SELECT kcu.TABLE_SCHEMA AS table_schema,
         kcu.TABLE_NAME AS table_name,
         kcu.COLUMN_NAME AS column_name,
         kcu.REFERENCED_TABLE_SCHEMA AS foreign_table_schema,
         kcu.REFERENCED_TABLE_NAME AS foreign_table_name,
         kcu.REFERENCED_COLUMN_NAME AS foreign_column_name
  FROM information_schema.KEY_COLUMN_USAGE kcu
  WHERE kcu.REFERENCED_TABLE_NAME IS NOT NULL
    AND kcu.TABLE_SCHEMA = ?
`;

export async function introspectTables(
  pool: Pool,
  database: string
): Promise<TableInfo[]> {
  const [tables] = (await pool.query(TABLES_QUERY, [database])) as [
    TableRow[],
    unknown,
  ];
  const [columns] = (await pool.query(COLUMNS_QUERY, [database])) as [
    ColumnRow[],
    unknown,
  ];
  const [primaryKeys] = (await pool.query(PRIMARY_KEYS_QUERY, [database])) as [
    KeyRow[],
    unknown,
  ];
  const [foreignKeys] = (await pool.query(FOREIGN_KEYS_QUERY, [database])) as [
    ForeignKeyRow[],
    unknown,
  ];

  return assembleTables({
    tables: tables.map((row) => ({
      schema: row.table_schema,
      name: row.table_name,
      rowEstimate: Number(row.row_estimate),
    })),
    columns: columns.map((row) => ({
      schema: row.table_schema,
      table: row.table_name,
      name: row.column_name,
      type: row.data_type,
      nullable: row.is_nullable === 'YES',
      defaultValue: row.column_default,
    })),
    primaryKeys: primaryKeys.map((row) => ({
      schema: row.table_schema,
      table: row.table_name,
      column: row.column_name,
    })),
    foreignKeys: foreignKeys.map((row) => ({
      schema: row.table_schema,
      table: row.table_name,
      column: row.column_name,
      foreignSchema: row.foreign_table_schema,
      foreignTable: row.foreign_table_name,
      foreignColumn: row.foreign_column_name,
    })),
  });
}
