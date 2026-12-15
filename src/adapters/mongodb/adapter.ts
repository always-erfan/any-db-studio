import type {
  Collection,
  Db,
  Document,
  Filter,
  MongoClient,
} from 'mongodb';
import { BaseAdapter } from '../base';
import { loadDriver } from '../load-driver';
import {
  ConnectionError,
  NotFoundError,
  QueryError,
} from '../errors';
import {
  buildMongoFilter,
  buildMongoSort,
  inferColumns,
  type DocumentLike,
} from './query';
import type {
  AdapterCapabilities,
  QueryOptions,
  QueryResult,
  RawQueryResult,
  TableInfo,
} from '../types';
import type { MongoDBConnectionConfig } from '../../types';

type ObjectIdConstructor = new (id?: string | number | Uint8Array) => unknown;

export class MongoDBAdapter extends BaseAdapter {
  private client: MongoClient | null = null;
  private db: Db | null = null;
  private ObjectId: ObjectIdConstructor | null = null;

  constructor(private readonly config: MongoDBConnectionConfig) {
    super();
  }

  async connect(): Promise<void> {
    if (this.client) return;

    const mongodb = await loadDriver<typeof import('mongodb')>('mongodb');

    try {
      this.client = new mongodb.MongoClient(this.config.uri);
      await this.client.connect();
      this.db = this.client.db(this.config.database);
      this.ObjectId = mongodb.ObjectId as unknown as ObjectIdConstructor;
      await this.db.command({ ping: 1 });
      this.connected = true;
    } catch (error) {
      await this.client?.close().catch(() => undefined);
      this.client = null;
      this.db = null;
      throw new ConnectionError(
        `Failed to connect to MongoDB: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async disconnect(): Promise<void> {
    if (!this.client) return;
    await this.client.close();
    this.client = null;
    this.db = null;
    this.ObjectId = null;
    this.connected = false;
  }

  async listTables(): Promise<TableInfo[]> {
    const db = this.getDb();

    try {
      const collections = await db
        .listCollections({ type: 'collection' }, { nameOnly: true })
        .toArray();

      const tables: TableInfo[] = [];

      for (const collection of collections) {
        const table = await this.getTable(collection.name);
        if (table) tables.push(table);
      }

      return tables;
    } catch (error) {
      throw new QueryError(
        `Failed to list collections: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async getTable(name: string): Promise<TableInfo | null> {
    const db = this.getDb();

    try {
      const existing = await db
        .listCollections({ name }, { nameOnly: true })
        .toArray();

      if (existing.length === 0) {
        return null;
      }

      const collection = db.collection<DocumentLike>(name);
      const samples = await collection.find({}).limit(50).toArray();
      const rowCount = await collection.estimatedDocumentCount();

      return {
        name,
        columns: inferColumns(samples),
        primaryKeys: ['_id'],
        rowCount,
        rowCountIsEstimate: true,
      };
    } catch (error) {
      throw new QueryError(
        `Failed to inspect collection "${name}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async getRecords(
    table: string,
    options: QueryOptions = {}
  ): Promise<QueryResult> {
    const collection = this.getCollection(table);
    const defaults = this.getDefaultQueryOptions();
    const limit = options.limit ?? defaults.limit;
    const offset = options.offset ?? defaults.offset;

    try {
      let searchFields = options.searchFields;

      if (options.search && (!searchFields || searchFields.length === 0)) {
        const info = await this.getTable(table);
        searchFields = info?.columns.map((column) => column.name) ?? [];
      }

      const filter = buildMongoFilter(
        { ...options, searchFields },
        (value) => this.toObjectId(value) ?? value
      );
      const sort = buildMongoSort(options.sort);
      const findOptions = Object.keys(sort).length > 0 ? { sort } : {};

      const [data, total] = await Promise.all([
        collection
          .find(filter, findOptions)
          .skip(offset)
          .limit(limit)
          .toArray(),
        collection.countDocuments(filter),
      ]);

      return {
        data: data as Record<string, unknown>[],
        total,
        limit,
        offset,
      };
    } catch (error) {
      throw new QueryError(
        `Failed to read documents from "${table}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async getRecordById(
    table: string,
    id: unknown
  ): Promise<Record<string, unknown> | null> {
    const collection = this.getCollection(table);

    try {
      const direct = await collection.findOne({
        _id: id,
      } as Filter<DocumentLike>);

      if (direct) return direct as Record<string, unknown>;

      const objectId = this.toObjectId(id);
      if (objectId) {
        const byObjectId = await collection.findOne({
          _id: objectId,
        } as Filter<DocumentLike>);
        return (byObjectId as Record<string, unknown>) ?? null;
      }

      return null;
    } catch (error) {
      throw new QueryError(
        `Failed to read document from "${table}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async insertRecord(
    table: string,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const collection = this.getCollection(table);

    try {
      const document = { ...data };

      if (document._id !== undefined) {
        document._id = this.toObjectId(document._id) ?? document._id;
      }

      const result = await collection.insertOne(document as Document);
      const inserted = await this.getRecordById(table, result.insertedId);

      return inserted ?? { ...document, _id: result.insertedId };
    } catch (error) {
      throw new QueryError(
        `Failed to insert document into "${table}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async updateRecord(
    table: string,
    id: unknown,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const collection = this.getCollection(table);

    try {
      const existing = await this.getRecordById(table, id);
      if (!existing) throw new NotFoundError(table, id);

      const changes = { ...data };
      delete changes._id;

      if (Object.keys(changes).length === 0) {
        return existing;
      }

      const updated = await collection.findOneAndUpdate(
        { _id: existing._id } as Filter<DocumentLike>,
        { $set: changes },
        { returnDocument: 'after' }
      );

      if (!updated) throw new NotFoundError(table, id);
      return updated as Record<string, unknown>;
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      throw new QueryError(
        `Failed to update document in "${table}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  async deleteRecord(table: string, id: unknown): Promise<void> {
    const collection = this.getCollection(table);

    try {
      const existing = await this.getRecordById(table, id);
      if (!existing) throw new NotFoundError(table, id);

      const result = await collection.deleteOne({
        _id: existing._id,
      } as Filter<DocumentLike>);

      if (result.deletedCount === 0) {
        throw new NotFoundError(table, id);
      }
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      throw new QueryError(
        `Failed to delete document from "${table}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  /**
   * Executes a MongoDB database command provided as JSON, e.g.
   * `{"find":"users","filter":{"active":true}}`.
   */
  async executeRaw(query: string): Promise<RawQueryResult> {
    const db = this.getDb();

    let command: Document;
    try {
      command = JSON.parse(query) as Document;
    } catch {
      throw new QueryError(
        'MongoDB raw queries must be JSON database commands, e.g. {"ping":1}'
      );
    }

    try {
      const result = (await db.command(command)) as Document & {
        cursor?: { firstBatch?: DocumentLike[] };
      };

      const batch = result.cursor?.firstBatch;
      if (Array.isArray(batch)) {
        return {
          data: batch,
          rowCount: batch.length,
          fields: batch.length > 0 ? Object.keys(batch[0]) : undefined,
        };
      }

      return {
        data: [result as DocumentLike],
        rowCount: 1,
        fields: Object.keys(result),
      };
    } catch (error) {
      throw new QueryError(
        `Failed to execute command: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        error
      );
    }
  }

  getCapabilities(): AdapterCapabilities {
    return {
      rawQueries: true,
      transactions: true,
      schemas: false,
      foreignKeys: false,
      fullTextSearch: true,
    };
  }

  private getDb(): Db {
    if (!this.db) {
      throw new ConnectionError('MongoDB connection is not established');
    }
    return this.db;
  }

  private getCollection(name: string): Collection<DocumentLike> {
    return this.getDb().collection<DocumentLike>(name);
  }

  private toObjectId(value: unknown): unknown | null {
    if (!this.ObjectId) return null;
    if (value instanceof this.ObjectId) return value;

    if (typeof value === 'string' && /^[0-9a-fA-F]{24}$/.test(value)) {
      return new this.ObjectId(value);
    }

    if (
      typeof value === 'object' &&
      value !== null &&
      '$oid' in value &&
      typeof (value as { $oid?: unknown }).$oid === 'string'
    ) {
      return new this.ObjectId((value as { $oid: string }).$oid);
    }

    return null;
  }
}
