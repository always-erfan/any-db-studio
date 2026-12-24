import type { Pool } from 'pg';
import { assembleTables } from '../sql/introspection';
import type { TableInfo } from '../types';

const EXCLUDED_SCHEMAS = "('pg_catalog', 'information_schema')";

type TableRow = {
  table_schema: string;
  table_name: string;
  row_estimate: string;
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
  SELECT n.nspname AS table_schema,
         c.relname AS table_name,
         c.reltuples::bigint AS row_estimate
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p')
    AND n.nspname NOT IN ${EXCLUDED_SCHEMAS}
  ORDER BY n.nspname, c.relname
`;

const COLUMNS_QUERY = `
  SELECT table_schema, table_name, column_name, data_type, is_nullable, column_default
  FROM information_schema.columns
  WHERE table_schema NOT IN ${EXCLUDED_SCHEMAS}
  ORDER BY table_schema, table_name, ordinal_position
`;

const PRIMARY_KEYS_QUERY = `
  SELECT tc.table_schema, tc.table_name, kcu.column_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  WHERE tc.constraint_type = 'PRIMARY KEY'
    AND tc.table_schema NOT IN ${EXCLUDED_SCHEMAS}
  ORDER BY kcu.ordinal_position
`;

const FOREIGN_KEYS_QUERY = `
  SELECT tc.table_schema,
         tc.table_name,
         kcu.column_name,
         ccu.table_schema AS foreign_table_schema,
         ccu.table_name AS foreign_table_name,
         ccu.column_name AS foreign_column_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  JOIN information_schema.constraint_column_usage ccu
    ON ccu.constraint_name = tc.constraint_name
   AND ccu.table_schema = tc.table_schema
  WHERE tc.constraint_type = 'FOREIGN KEY'
    AND tc.table_schema NOT IN ${EXCLUDED_SCHEMAS}
`;

export async function introspectTables(pool: Pool): Promise<TableInfo[]> {
  const [tables, columns, primaryKeys, foreignKeys] = await Promise.all([
    pool.query<TableRow>(TABLES_QUERY),
    pool.query<ColumnRow>(COLUMNS_QUERY),
    pool.query<KeyRow>(PRIMARY_KEYS_QUERY),
    pool.query<ForeignKeyRow>(FOREIGN_KEYS_QUERY),
  ]);

  return assembleTables({
    tables: tables.rows.map((row) => ({
      schema: row.table_schema,
      name: row.table_name,
      rowEstimate: Number(row.row_estimate),
    })),
    columns: columns.rows.map((row) => ({
      schema: row.table_schema,
      table: row.table_name,
      name: row.column_name,
      type: row.data_type,
      nullable: row.is_nullable === 'YES',
      defaultValue: row.column_default,
    })),
    primaryKeys: primaryKeys.rows.map((row) => ({
      schema: row.table_schema,
      table: row.table_name,
      column: row.column_name,
    })),
    foreignKeys: foreignKeys.rows.map((row) => ({
      schema: row.table_schema,
      table: row.table_name,
      column: row.column_name,
      foreignSchema: row.foreign_table_schema,
      foreignTable: row.foreign_table_name,
      foreignColumn: row.foreign_column_name,
    })),
  });
}
