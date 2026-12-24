import { adapterRegistry } from './registry';
import { SQLiteAdapter } from './sqlite';
import { PostgreSQLAdapter } from './postgres';
import { MySQLAdapter } from './mysql';
import { MongoDBAdapter } from './mongodb';

export { BaseAdapter } from './base';
export { BaseSqlAdapter } from './sql/adapter';
export { SQLiteAdapter } from './sqlite';
export { PostgreSQLAdapter } from './postgres';
export { MySQLAdapter } from './mysql';
export { MongoDBAdapter } from './mongodb';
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
