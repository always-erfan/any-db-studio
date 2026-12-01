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
  value: unknown;
}

export interface SortCondition {
  field: string;
  direction: SortDirection;
}

export interface QueryOptions {
  limit?: number;
  offset?: number;
  sort?: SortCondition[];
  filter?: FilterCondition[];
  search?: string;
  searchFields?: string[];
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

export interface QueryResult<T = Record<string, unknown>> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface RawQueryResult {
  data: Record<string, unknown>[];
  rowCount: number;
  fields?: string[];
}

export interface DatabaseAdapter {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;

  listTables(): Promise<TableInfo[]>;
  getTable(name: string): Promise<TableInfo | null>;

  getRecords(
    table: string,
    options?: QueryOptions
  ): Promise<QueryResult>;

  getRecordById(
    table: string,
    id: unknown
  ): Promise<Record<string, unknown> | null>;

  insertRecord(
    table: string,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  updateRecord(
    table: string,
    id: unknown,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  deleteRecord(table: string, id: unknown): Promise<void>;

  executeRaw?(query: string): Promise<RawQueryResult>;

  getCapabilities(): AdapterCapabilities;
}

export interface AdapterCapabilities {
  rawQueries: boolean;
  transactions: boolean;
  schemas: boolean;
  foreignKeys: boolean;
  fullTextSearch: boolean;
}

export interface AdapterConstructor {
  new (connection: unknown): DatabaseAdapter;
}
export interface PostgresSSLConfig {
  rejectUnauthorized?: boolean;
  ca?: string;
  cert?: string;
  key?: string;
}

export interface PostgresConnectionConfig {
  connectionString?: string;
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
  schema?: string;
  ssl?: boolean | PostgresSSLConfig;
  maxConnections?: number;
}