import type { FilterCondition, FilterOperator, QueryOptions, SortCondition, TableInfo } from '../types';
import { ValidationError } from '../errors';

export type ReturningPlacement = 'suffix' | 'output';

export interface SqlDialect {
  quote(identifier: string): string;
  placeholder(index: number): string;
  toText(column: string): string;
  insensitiveLike: string;
  supportsReturning: boolean;
  /** Where the inserted/updated row is returned from. Defaults to 'suffix'. */
  returningPlacement?: ReturningPlacement;
  /** Pagination syntax; defaults to MySQL/PostgreSQL-style LIMIT/OFFSET. */
  pagination?: 'limit' | 'offset-fetch';
  emptyInsertClause: string;
}

export const postgresDialect: SqlDialect = {
  quote: (identifier) => `"${identifier.replace(/"/g, '""')}"`,
  placeholder: (index) => `$${index}`,
  toText: (column) => `${column}::text`,
  insensitiveLike: 'ILIKE',
  supportsReturning: true,
  emptyInsertClause: 'DEFAULT VALUES',
};

export const sqliteDialect: SqlDialect = {
  quote: (identifier) => `"${identifier.replace(/"/g, '""')}"`,
  placeholder: () => '?',
  toText: (column) => `CAST(${column} AS TEXT)`,
  insensitiveLike: 'LIKE',
  supportsReturning: false,
  emptyInsertClause: 'DEFAULT VALUES',
};

export const libsqlDialect: SqlDialect = {
  quote: (identifier) => `"${identifier.replace(/"/g, '""')}"`,
  placeholder: () => '?',
  toText: (column) => `CAST(${column} AS TEXT)`,
  insensitiveLike: 'LIKE',
  supportsReturning: true,
  emptyInsertClause: 'DEFAULT VALUES',
};

export const duckdbDialect: SqlDialect = {
  quote: (identifier) => `"${identifier.replace(/"/g, '""')}"`,
  placeholder: () => '?',
  toText: (column) => `CAST(${column} AS VARCHAR)`,
  insensitiveLike: 'ILIKE',
  supportsReturning: true,
  emptyInsertClause: 'DEFAULT VALUES',
};

export const sqlserverDialect: SqlDialect = {
  quote: (identifier) => `[${identifier.replace(/\]/g, ']]')}]`,
  placeholder: (index) => `@p${index}`,
  toText: (column) => `CAST(${column} AS NVARCHAR(MAX))`,
  insensitiveLike: 'LIKE',
  supportsReturning: true,
  returningPlacement: 'output',
  pagination: 'offset-fetch',
  emptyInsertClause: 'DEFAULT VALUES',
};

export const mysqlDialect: SqlDialect = {
  quote: (identifier) => `\`${identifier.replace(/`/g, '``')}\``,
  placeholder: () => '?',
  toText: (column) => `CAST(${column} AS CHAR)`,
  insensitiveLike: 'LIKE',
  supportsReturning: false,
  emptyInsertClause: '() VALUES ()',
};

const COMPARISON_OPERATORS: Partial<Record<FilterOperator, string>> = {
  eq: '=',
  neq: '<>',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
};

export interface CompiledClause {
  sql: string;
  params: unknown[];
}

export function buildFilters(
  dialect: SqlDialect,
  options: QueryOptions = {},
  startIndex = 1
): CompiledClause {
  const params: unknown[] = [];
  const clauses: string[] = [];
  let index = startIndex;

  const nextPlaceholder = (): string => dialect.placeholder(index++);

  for (const filter of options.filter ?? []) {
    const column = dialect.quote(filter.field);

    if (filter.operator === 'is_null') {
      clauses.push(`${column} IS NULL`);
      continue;
    }

    if (filter.operator === 'is_not_null') {
      clauses.push(`${column} IS NOT NULL`);
      continue;
    }

    if (filter.operator === 'in' || filter.operator === 'not_in') {
      const values = Array.isArray(filter.value) ? filter.value : [filter.value];
      if (values.length === 0) {
        clauses.push(filter.operator === 'in' ? '1 = 0' : '1 = 1');
        continue;
      }
      const placeholders = values.map((value) => {
        params.push(value);
        return nextPlaceholder();
      });
      const operator = filter.operator === 'in' ? 'IN' : 'NOT IN';
      clauses.push(`${column} ${operator} (${placeholders.join(', ')})`);
      continue;
    }

    if (filter.operator === 'like' || filter.operator === 'ilike') {
      params.push(filter.value);
      const operator = filter.operator === 'ilike' ? dialect.insensitiveLike : 'LIKE';
      clauses.push(`${column} ${operator} ${nextPlaceholder()}`);
      continue;
    }

    const operator = COMPARISON_OPERATORS[filter.operator];
    if (!operator) {
      throw new ValidationError(`Unsupported filter operator: ${filter.operator}`);
    }

    params.push(filter.value);
    clauses.push(`${column} ${operator} ${nextPlaceholder()}`);
  }

  const search = options.search?.trim();
  const searchFields = options.searchFields ?? [];

  if (search && searchFields.length > 0) {
    const searchClauses = searchFields.map((field) => {
      params.push(`%${search}%`);
      return `${dialect.toText(dialect.quote(field))} ${dialect.insensitiveLike} ${nextPlaceholder()}`;
    });
    clauses.push(`(${searchClauses.join(' OR ')})`);
  }

  return {
    sql: clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

export function buildOrderBy(dialect: SqlDialect, sort: SortCondition[] = []): string {
  if (sort.length === 0) return '';

  const parts = sort.map((condition) => {
    const direction = condition.direction === 'desc' ? 'DESC' : 'ASC';
    return `${dialect.quote(condition.field)} ${direction}`;
  });

  return ` ORDER BY ${parts.join(', ')}`;
}

export function buildKeyFilters(table: TableInfo, id: unknown): FilterCondition[] {
  const keys = table.primaryKeys;

  if (keys.length === 0) {
    throw new ValidationError(`Table "${table.name}" has no primary key`);
  }

  if (keys.length === 1) {
    return [{ field: keys[0], operator: 'eq', value: id }];
  }

  if (typeof id !== 'object' || id === null) {
    throw new ValidationError(
      `Table "${table.name}" has a composite primary key. Provide an object with: ${keys.join(', ')}`
    );
  }

  const record = id as Record<string, unknown>;

  return keys.map((key) => {
    if (!(key in record)) {
      throw new ValidationError(`Missing primary key field: ${key}`);
    }
    return { field: key, operator: 'eq', value: record[key] };
  });
}