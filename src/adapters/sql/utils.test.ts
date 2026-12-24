import { describe, expect, it } from 'vitest';
import {
  buildFilters,
  buildKeyFilters,
  buildOrderBy,
  duckdbDialect,
  mysqlDialect,
  postgresDialect,
  sqliteDialect,
  sqlserverDialect,
} from './utils';
import type { TableInfo } from '../types';

const table: TableInfo = {
  name: 'users',
  columns: [
    { name: 'id', type: 'integer', nullable: false, primaryKey: true },
    { name: 'email', type: 'text', nullable: false, primaryKey: false },
  ],
  primaryKeys: ['id'],
};

describe('buildFilters', () => {
  it('builds postgres filters with increasing placeholders', () => {
    const result = buildFilters(postgresDialect, {
      filter: [
        { field: 'name', operator: 'eq', value: 'Ada' },
        { field: 'age', operator: 'gte', value: 18 },
      ],
    });

    expect(result.sql).toBe(' WHERE "name" = $1 AND "age" >= $2');
    expect(result.params).toEqual(['Ada', 18]);
  });

  it('supports null, in and search filters', () => {
    const result = buildFilters(sqliteDialect, {
      filter: [
        { field: 'deleted_at', operator: 'is_null', value: undefined },
        { field: 'role', operator: 'in', value: ['admin', 'user'] },
      ],
      search: 'ada',
      searchFields: ['name', 'email'],
    });

    expect(result.sql).toBe(
      ' WHERE "deleted_at" IS NULL AND "role" IN (?, ?) AND (CAST("name" AS TEXT) LIKE ? OR CAST("email" AS TEXT) LIKE ?)'
    );
    expect(result.params).toEqual(['admin', 'user', '%ada%', '%ada%']);
  });

  it('uses backticks and q-mark placeholders for mysql', () => {
    const result = buildFilters(mysqlDialect, {
      filter: [
        { field: 'name', operator: 'like', value: '%ada%' },
        { field: 'id', operator: 'in', value: [1, 2] },
      ],
      search: 'grace',
      searchFields: ['name'],
    });

    expect(result.sql).toBe(
      ' WHERE `name` LIKE ? AND `id` IN (?, ?) AND (CAST(`name` AS CHAR) LIKE ?)'
    );
    expect(result.params).toEqual(['%ada%', 1, 2, '%grace%']);
  });

  it('honours a custom starting placeholder', () => {
    const result = buildFilters(
      postgresDialect,
      { filter: [{ field: 'id', operator: 'eq', value: 1 }] },
      3
    );

    expect(result.sql).toBe(' WHERE "id" = $3');
  });

  it('returns an empty clause without filters', () => {
    expect(buildFilters(postgresDialect)).toEqual({ sql: '', params: [] });
  });

  it('uses named placeholders and bracketed identifiers for SQL Server', () => {
    const result = buildFilters(sqlserverDialect, {
      filter: [
        { field: 'name', operator: 'ilike', value: '%ada%' },
        { field: 'id', operator: 'in', value: [1, 2] },
      ],
      search: 'x',
      searchFields: ['name'],
    });

    expect(result.sql).toBe(
      ' WHERE [name] LIKE @p1 AND [id] IN (@p2, @p3) AND (CAST([name] AS NVARCHAR(MAX)) LIKE @p4)'
    );
    expect(result.params).toEqual(['%ada%', 1, 2, '%x%']);
  });

  it('uses ILIKE and q-mark placeholders for DuckDB', () => {
    const result = buildFilters(duckdbDialect, {
      filter: [{ field: 'name', operator: 'ilike', value: '%ada%' }],
    });

    expect(result.sql).toBe(' WHERE "name" ILIKE ?');
    expect(result.params).toEqual(['%ada%']);
  });
});

describe('buildOrderBy', () => {
  it('quotes fields and applies directions', () => {
    expect(
      buildOrderBy(postgresDialect, [
        { field: 'name', direction: 'asc' },
        { field: 'id', direction: 'desc' },
      ])
    ).toBe(' ORDER BY "name" ASC, "id" DESC');
  });

  it('returns an empty string without sort conditions', () => {
    expect(buildOrderBy(sqliteDialect)).toBe('');
  });
});

describe('buildKeyFilters', () => {
  it('creates a filter for a single primary key', () => {
    expect(buildKeyFilters(table, 7)).toEqual([
      { field: 'id', operator: 'eq', value: 7 },
    ]);
  });

  it('requires an object for composite primary keys', () => {
    const composite: TableInfo = {
      ...table,
      primaryKeys: ['tenant_id', 'id'],
    };

    expect(buildKeyFilters(composite, { tenant_id: 1, id: 2 })).toEqual([
      { field: 'tenant_id', operator: 'eq', value: 1 },
      { field: 'id', operator: 'eq', value: 2 },
    ]);

    expect(() => buildKeyFilters(composite, 2)).toThrow(
      /composite primary key/
    );
  });

  it('fails when the table has no primary key', () => {
    expect(() =>
      buildKeyFilters({ ...table, primaryKeys: [] }, 1)
    ).toThrow(/no primary key/);
  });
});
