import { adapterRegistry } from './registry';
import { SQLiteAdapter } from './sqlite';
import { PostgreSQLAdapter } from './postgres';

export { BaseAdapter } from './base';
export { SQLiteAdapter } from './sqlite';
export { PostgreSQLAdapter } from './postgres';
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