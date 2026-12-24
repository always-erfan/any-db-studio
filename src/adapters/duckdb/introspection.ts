import { assembleTables } from '../sql/introspection';
import type { TableInfo } from '../types';

export type DuckDBQuery = <T>(sql: string) => Promise<T[]>;

interface TableRow {
  schema: string;
  name: string;
  row_estimate: number | string | bigint | null;
}

interface ColumnRow {
  schema: string;
  table: string;
  name: string;
  type: string;
  is_nullable: boolean | string;
  column_default: string | null;
}

interface ConstraintRow {
  schema: string;
  table: string;
  constraint_type: 'PRIMARY KEY' | 'FOREIGN KEY';
  constraint_column_names: string[];
  referenced_table: string | null;
  referenced_column_names: string[] | null;
}

interface KeyRow {
  schema: string;
  table: string;
  column: string;
}

interface ForeignKeyRow extends KeyRow {
  foreignSchema: string;
  foreignTable: string;
  foreignColumn: string;
}

const TABLES_QUERY = `
  SELECT schema_name AS schema,
         table_name AS name,
         estimated_size AS row_estimate
  FROM duckdb_tables()
  WHERE NOT internal
    AND database_name = current_database()
  ORDER BY schema_name, table_name
`;

const COLUMNS_QUERY = `
  SELECT schema_name AS schema,
         table_name AS "table",
         column_name AS name,
         data_type AS type,
         is_nullable,
         column_default
  FROM duckdb_columns()
  WHERE NOT internal
    AND database_name = current_database()
  ORDER BY schema_name, table_name, column_index
`;

const CONSTRAINTS_QUERY = `
  SELECT schema_name AS schema,
         table_name AS "table",
         constraint_type,
         constraint_column_names,
         referenced_table,
         referenced_column_names
  FROM duckdb_constraints()
  WHERE database_name = current_database()
    AND constraint_type IN ('PRIMARY KEY', 'FOREIGN KEY')
  ORDER BY schema_name, table_name, constraint_index
`;

export async function introspectTables(
  query: DuckDBQuery
): Promise<TableInfo[]> {
  const [tables, columns, constraints] = await Promise.all([
    query<TableRow>(TABLES_QUERY),
    query<ColumnRow>(COLUMNS_QUERY),
    query<ConstraintRow>(CONSTRAINTS_QUERY),
  ]);

  const primaryKeys: KeyRow[] = [];
  const foreignKeys: ForeignKeyRow[] = [];

  for (const constraint of constraints) {
    const columnNames = constraint.constraint_column_names ?? [];

    if (constraint.constraint_type === 'PRIMARY KEY') {
      for (const column of columnNames) {
        primaryKeys.push({
          schema: constraint.schema,
          table: constraint.table,
          column,
        });
      }
      continue;
    }

    const referencedColumns = constraint.referenced_column_names ?? [];
    if (!constraint.referenced_table) continue;

    columnNames.forEach((column, index) => {
      const foreignColumn = referencedColumns[index];
      if (!foreignColumn) return;
      foreignKeys.push({
        schema: constraint.schema,
        table: constraint.table,
        column,
        foreignSchema: constraint.schema,
        foreignTable: constraint.referenced_table as string,
        foreignColumn,
      });
    });
  }

  return assembleTables({
    tables: tables.map((row) => ({
      schema: row.schema,
      name: row.name,
      rowEstimate: Number(row.row_estimate),
    })),
    columns: columns.map((row) => ({
      schema: row.schema,
      table: row.table,
      name: row.name,
      type: row.type,
      nullable: row.is_nullable === true || row.is_nullable === 'YES',
      defaultValue: row.column_default,
    })),
    primaryKeys,
    foreignKeys,
  });
}
