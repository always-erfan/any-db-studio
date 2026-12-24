import type {
  DatabaseAdapter,
  AdapterCapabilities,
  QueryOptions,
  QueryResult,
  TableInfo,
} from './types';
export abstract class BaseAdapter implements DatabaseAdapter {
  protected connected = false;

  abstract connect(): Promise<void>;
  abstract disconnect(): Promise<void>;
  abstract listTables(): Promise<TableInfo[]>;
  abstract getTable(name: string): Promise<TableInfo | null>;
  abstract getRecords(
    table: string,
    options?: QueryOptions
  ): Promise<QueryResult>;
  abstract getRecordById(
    table: string,
    id: unknown
  ): Promise<Record<string, unknown> | null>;
  abstract insertRecord(
    table: string,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  abstract updateRecord(
    table: string,
    id: unknown,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  abstract deleteRecord(table: string, id: unknown): Promise<void>;
  abstract getCapabilities(): AdapterCapabilities;

  isConnected(): boolean {
    return this.connected;
  }

  executeRaw?(query: string): Promise<{
    data: Record<string, unknown>[];
    rowCount: number;
    fields?: string[];
  }>;

  protected getDefaultQueryOptions(): Required<
    Pick<QueryOptions, 'limit' | 'offset'>
  > {
    return {
      limit: 50,
      offset: 0,
    };
  }
}