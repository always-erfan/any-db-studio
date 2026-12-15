import type { Pool } from 'mysql2/promise';
import type { ColumnInfo, TableInfo } from '../types';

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

  const columnsByTable = new Map<string, ColumnInfo[]>();
  const primaryKeysByTable = new Map<string, string[]>();
  const foreignKeysByColumn = new Map<
    string,
    { table: string; column: string }
  >();

  for (const row of foreignKeys) {
    foreignKeysByColumn.set(
      `${row.table_schema}.${row.table_name}.${row.column_name}`,
      {
        table: `${row.foreign_table_schema}.${row.foreign_table_name}`,
        column: row.foreign_column_name,
      }
    );
  }

  for (const row of columns) {
    const key = `${row.table_schema}.${row.table_name}`;
    const list = columnsByTable.get(key) ?? [];

    list.push({
      name: row.column_name,
      type: row.data_type,
      nullable: row.is_nullable === 'YES',
      primaryKey: false,
      defaultValue: row.column_default,
      foreignKey: foreignKeysByColumn.get(`${key}.${row.column_name}`),
    });

    columnsByTable.set(key, list);
  }

  for (const row of primaryKeys) {
    const key = `${row.table_schema}.${row.table_name}`;
    const list = primaryKeysByTable.get(key) ?? [];
    list.push(row.column_name);
    primaryKeysByTable.set(key, list);
  }

  return tables.map((row) => {
    const key = `${row.table_schema}.${row.table_name}`;
    const tableColumns = columnsByTable.get(key) ?? [];
    const tablePrimaryKeys = primaryKeysByTable.get(key) ?? [];
    const estimate = Number(row.row_estimate);

    for (const column of tableColumns) {
      column.primaryKey = tablePrimaryKeys.includes(column.name);
    }

    return {
      name: row.table_name,
      schema: row.table_schema,
      columns: tableColumns,
      primaryKeys: tablePrimaryKeys,
      rowCount:
        Number.isFinite(estimate) && estimate >= 0 ? estimate : undefined,
      rowCountIsEstimate: true,
    };
  });
}
