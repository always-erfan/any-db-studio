import { BaseAdapter } from '../base';
import {
  AdapterError,
  NotFoundError,
  QueryError,
  TableNotFoundError,
} from '../errors';
import type {
  QueryOptions,
  QueryResult,
  TableInfo,
} from '../types';
import type { SqlExecution } from './executor';
import {
  buildFilters,
  buildKeyFilters,
  buildOrderBy,
  type SqlDialect,
} from './utils';

/**
 * Shared CRUD implementation for SQL adapters. Subclasses only provide the
 * dialect, identifier qualification and a normalized query executor.
 */
export abstract class BaseSqlAdapter extends BaseAdapter {
  protected abstract getDialect(): SqlDialect;
  protected abstract qualify(table: string): string;
  protected abstract execute(
    sql: string,
    params?: unknown[]
  ): Promise<SqlExecution>;

  protected async requireTable(name: string): Promise<TableInfo> {
    const table = await this.getTable(name);
    if (!table) throw new TableNotFoundError(name);
    return table;
  }

  /** Hook for adapters that cache introspection data. */
  protected onDataChanged(): void {
    // No-op by default.
  }

  async getRecords(
    table: string,
    options: QueryOptions = {}
  ): Promise<QueryResult> {
    const dialect = this.getDialect();
    const defaults = this.getDefaultQueryOptions();
    const limit = options.limit ?? defaults.limit;
    const offset = options.offset ?? defaults.offset;
    const target = this.qualify(table);

    const where = buildFilters(dialect, options);
    const orderBy = buildOrderBy(dialect, options.sort);
    const limitPlaceholder = dialect.placeholder(where.params.length + 1);
    const offsetPlaceholder = dialect.placeholder(where.params.length + 2);
    const pagination =
      dialect.pagination === 'offset-fetch'
        ? `${orderBy || ' ORDER BY (SELECT NULL)'} OFFSET ${offsetPlaceholder} ROWS FETCH NEXT ${limitPlaceholder} ROWS ONLY`
        : `${orderBy} LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`;

    try {
      const [dataResult, countResult] = await Promise.all([
        this.execute(
          `SELECT * FROM ${target}${where.sql}${pagination}`,
          [...where.params, limit, offset]
        ),
        this.execute(
          `SELECT COUNT(*) AS count FROM ${target}${where.sql}`,
          where.params
        ),
      ]);

      return {
        data: dataResult.rows,
        total: Number(countResult.rows[0]?.count ?? 0),
        limit,
        offset,
      };
    } catch (error) {
      this.fail('read records from', table, error);
    }
  }

  async getRecordById(
    table: string,
    id: unknown
  ): Promise<Record<string, unknown> | null> {
    const info = await this.requireTable(table);
    const dialect = this.getDialect();
    const where = buildFilters(dialect, {
      filter: buildKeyFilters(info, id),
    });

    try {
      const select =
        dialect.pagination === 'offset-fetch'
          ? `SELECT TOP 1 * FROM ${this.qualify(table)}${where.sql}`
          : `SELECT * FROM ${this.qualify(table)}${where.sql} LIMIT 1`;
      const result = await this.execute(select, where.params);
      return result.rows[0] ?? null;
    } catch (error) {
      this.fail('read record from', table, error);
    }
  }

  async insertRecord(
    table: string,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const info = await this.requireTable(table);
    const dialect = this.getDialect();
    const target = this.qualify(table);
    const columns = Object.keys(data);

    const output = this.returningOutputClause(dialect);
    const returning = this.returningSuffix(dialect);

    const statement =
      columns.length === 0
        ? `INSERT INTO ${target}${output} ${dialect.emptyInsertClause}${returning}`
        : `INSERT INTO ${target} (${columns
            .map((column) => dialect.quote(column))
            .join(', ')})${output} VALUES (${columns
            .map((_, index) => dialect.placeholder(index + 1))
            .join(', ')})${returning}`;

    try {
      const result = await this.execute(statement, Object.values(data));
      this.onDataChanged();

      if (dialect.supportsReturning) {
        return result.rows[0] ?? data;
      }

      const id = this.resolveInsertedId(info, data, result.lastInsertId);
      if (id !== undefined && id !== null) {
        const inserted = await this.getRecordById(table, id);
        if (inserted) return inserted;
      }

      return data;
    } catch (error) {
      this.fail('insert record into', table, error);
    }
  }

  async updateRecord(
    table: string,
    id: unknown,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const info = await this.requireTable(table);
    const columns = Object.keys(data);

    if (columns.length === 0) {
      const existing = await this.getRecordById(table, id);
      if (!existing) throw new NotFoundError(table, id);
      return existing;
    }

    const dialect = this.getDialect();
    const assignments = columns.map(
      (column, index) =>
        `${dialect.quote(column)} = ${dialect.placeholder(index + 1)}`
    );
    const where = buildFilters(
      dialect,
      { filter: buildKeyFilters(info, id) },
      columns.length + 1
    );
    const output = this.returningOutputClause(dialect);
    const returning = this.returningSuffix(dialect);

    try {
      const result = await this.execute(
        `UPDATE ${this.qualify(table)} SET ${assignments.join(
          ', '
        )}${output}${where.sql}${returning}`,
        [...Object.values(data), ...where.params]
      );
      this.onDataChanged();

      if (dialect.supportsReturning) {
        if (result.rowCount === 0 || !result.rows[0]) {
          throw new NotFoundError(table, id);
        }
        return result.rows[0];
      }

      if (result.rowCount === 0) {
        throw new NotFoundError(table, id);
      }

      const updated = await this.getRecordById(table, id);
      if (!updated) throw new NotFoundError(table, id);
      return updated;
    } catch (error) {
      this.fail('update record in', table, error);
    }
  }

  async deleteRecord(table: string, id: unknown): Promise<void> {
    const info = await this.requireTable(table);
    const dialect = this.getDialect();
    const where = buildFilters(dialect, {
      filter: buildKeyFilters(info, id),
    });

    try {
      const result = await this.execute(
        `DELETE FROM ${this.qualify(table)}${where.sql}`,
        where.params
      );
      this.onDataChanged();

      if (result.rowCount === 0) {
        throw new NotFoundError(table, id);
      }
    } catch (error) {
      this.fail('delete record from', table, error);
    }
  }

  private returningOutputClause(dialect: SqlDialect): string {
    return dialect.supportsReturning && dialect.returningPlacement === 'output'
      ? ' OUTPUT INSERTED.*'
      : '';
  }

  private returningSuffix(dialect: SqlDialect): string {
    return dialect.supportsReturning && dialect.returningPlacement !== 'output'
      ? ' RETURNING *'
      : '';
  }

  private resolveInsertedId(
    table: TableInfo,
    data: Record<string, unknown>,
    lastInsertId: unknown
  ): unknown {
    if (table.primaryKeys.length > 1) {
      const compositeKey = Object.fromEntries(
        table.primaryKeys.map((key) => [key, data[key]])
      );
      if (Object.values(compositeKey).every((value) => value !== undefined)) {
        return compositeKey;
      }
      return undefined;
    }

    if (table.primaryKeys.length === 1) {
      return data[table.primaryKeys[0]] ?? lastInsertId;
    }

    return undefined;
  }

  private fail(action: string, table: string, error: unknown): never {
    if (error instanceof AdapterError) throw error;
    throw new QueryError(
      `Failed to ${action} "${table}": ${
        error instanceof Error ? error.message : 'Unknown error'
      }`,
      error
    );
  }
}
