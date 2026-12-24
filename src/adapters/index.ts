import { adapterRegistry } from './registry';
import { SQLiteAdapter } from './sqlite';
import { PostgreSQLAdapter } from './postgres';
import { MySQLAdapter } from './mysql';
import { MongoDBAdapter } from './mongodb';
import { SQLServerAdapter } from './sqlserver';
import { LibSQLAdapter } from './libsql';
import { DuckDBAdapter } from './duckdb';

export { BaseAdapter } from './base';
export { BaseSqlAdapter } from './sql/adapter';
export { SQLiteAdapter } from './sqlite';
export { PostgreSQLAdapter } from './postgres';
export { MySQLAdapter } from './mysql';
export { MongoDBAdapter } from './mongodb';
export { SQLServerAdapter } from './sqlserver';
export { LibSQLAdapter } from './libsql';
export { DuckDBAdapter } from './duckdb';
export { adapterRegistry } from './registry';
export { loadDriver } from './load-driver';
export {
  AdapterError,
  ConnectionError,
  QueryError,
  TableNotFoundError,
  NotFoundError,
  ValidationError,
  AdapterNotFoundError,
} from './errors';
export type {
  DatabaseAdapter,
  AdapterConstructor,
  AdapterCapabilities,
  QueryOptions,
  QueryResult,
  RawQueryResult,
  TableInfo,
  ColumnInfo,
  FilterCondition,
  FilterOperator,
  SortCondition,
  SortDirection,
} from './types';

adapterRegistry.register('sqlite', SQLiteAdapter);
adapterRegistry.register('postgresql', PostgreSQLAdapter);
adapterRegistry.register('mysql', MySQLAdapter);
adapterRegistry.register('mongodb', MongoDBAdapter);
adapterRegistry.register('sqlserver', SQLServerAdapter);
adapterRegistry.register('libsql', LibSQLAdapter);
adapterRegistry.register('duckdb', DuckDBAdapter);
