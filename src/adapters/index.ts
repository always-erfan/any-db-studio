export { BaseAdapter } from './base';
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