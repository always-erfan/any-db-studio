export type AdapterType =
  | 'postgresql'
  | 'mysql'
  | 'sqlite'
  | 'mongodb'
  | 'sqlserver'
  | 'libsql'
  | 'duckdb'
  | 'custom';

export type SortDirection = 'asc' | 'desc';

export type FilterOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'like'
  | 'ilike'
  | 'in'
  | 'not_in'
  | 'is_null'
  | 'is_not_null';

export interface FilterCondition {
  field: string;
  operator: FilterOperator;
  value?: unknown;
}

export interface SortCondition {
  field: string;
  direction: SortDirection;
}

export interface ColumnInfo {
  name: string;
  type: string;
  nullable: boolean;
  primaryKey: boolean;
  defaultValue?: unknown;
  foreignKey?: {
    table: string;
    column: string;
  };
}

export interface TableInfo {
  name: string;
  schema?: string;
  columns: ColumnInfo[];
  rowCount?: number;
  rowCountIsEstimate?: boolean;
  primaryKeys: string[];
}

export interface AdapterCapabilities {
  rawQueries: boolean;
  transactions: boolean;
  schemas: boolean;
  foreignKeys: boolean;
  fullTextSearch: boolean;
}

export interface ConnectionSummary {
  host?: string;
  port?: string | number;
  database?: string;
  schema?: string;
  file?: string;
}

export interface StudioInfo {
  name: string;
  version: string;
  adapter: AdapterType;
  connected: boolean;
  studio?: {
    port: number;
    host: string;
    basePath: string;
  };
  connection?: ConnectionSummary;
  capabilities: AdapterCapabilities;
}

export interface RecordPage {
  data: Record<string, unknown>[];
  total: number;
  limit: number;
  offset: number;
}

export interface RawQueryResult {
  data: Record<string, unknown>[];
  rowCount: number;
  fields?: string[];
}

export type CellValue = unknown;
