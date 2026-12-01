export { BaseAdapter } from './base';
export { SQLiteAdapter } from './sqlite';
export { adapterRegistry } from './registry';
export {
  AdapterError,
  ConnectionError,
  QueryError,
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

import { adapterRegistry } from './registry';
import { SQLiteAdapter } from './sqlite';

adapterRegistry.register('sqlite', SQLiteAdapter as any);
