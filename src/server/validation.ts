import type { Context } from 'hono';
import { z } from 'zod';
import { ValidationError } from '../adapters/errors';
import type {
  FilterCondition,
  FilterOperator,
  QueryOptions,
  SortCondition,
} from '../adapters/types';

const filterOperators = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'like',
  'ilike',
  'in',
  'not_in',
  'is_null',
  'is_not_null',
] as const satisfies readonly FilterOperator[];

const filterSchema = z.array(
  z.object({
    field: z.string().min(1),
    operator: z.enum(filterOperators),
    value: z.unknown().optional(),
  })
);

const sortSchema = z.array(
  z.object({
    field: z.string().min(1),
    direction: z.enum(['asc', 'desc']).default('asc'),
  })
);

const queryStringSchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  sort: z.string().optional(),
  filter: z.string().optional(),
  search: z.string().optional(),
  searchFields: z.string().optional(),
});

export const rawQuerySchema = z.object({
  query: z.string().min(1, 'Query must not be empty'),
});

export const recordBodySchema = z.record(z.string(), z.unknown());

export async function readBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new ValidationError('Request body must be valid JSON');
  }
}

function parseJson(value: string, label: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    throw new ValidationError(`Invalid JSON provided for "${label}"`);
  }
}

export function parseSort(raw: string | undefined): SortCondition[] | undefined {
  if (!raw) return undefined;

  if (raw.trim().startsWith('[')) {
    const parsed = parseJson(raw, 'sort');
    return sortSchema.parse(parsed);
  }

  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [field, direction] = part.split(':');
      if (!field) {
        throw new ValidationError(`Invalid sort expression: "${part}"`);
      }
      if (direction && direction !== 'asc' && direction !== 'desc') {
        throw new ValidationError(
          `Invalid sort direction "${direction}" for field "${field}"`
        );
      }
      return {
        field,
        direction: (direction ?? 'asc') as SortCondition['direction'],
      };
    });
}

export function parseFilter(
  raw: string | undefined
): FilterCondition[] | undefined {
  if (!raw) return undefined;

  const parsed = parseJson(raw, 'filter');
  return filterSchema.parse(parsed).map((item) => ({
    field: item.field,
    operator: item.operator,
    value: item.value,
  }));
}

export function parseSearchFields(
  raw: string | undefined
): string[] | undefined {
  if (!raw) return undefined;

  if (raw.trim().startsWith('[')) {
    const parsed = parseJson(raw, 'searchFields');
    return z.array(z.string().min(1)).parse(parsed);
  }

  return raw
    .split(',')
    .map((field) => field.trim())
    .filter(Boolean);
}

export function parseQueryOptions(
  query: Record<string, string>
): QueryOptions {
  const parsed = queryStringSchema.parse(query);

  return {
    limit: parsed.limit,
    offset: parsed.offset,
    sort: parseSort(parsed.sort),
    filter: parseFilter(parsed.filter),
    search: parsed.search,
    searchFields: parseSearchFields(parsed.searchFields),
  };
}

export function parseRecordId(raw: string): unknown {
  let id = raw;

  try {
    id = decodeURIComponent(raw);
  } catch {
    // Keep the original value when it is not valid percent-encoding.
  }

  const trimmed = id.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseJson(trimmed, 'record id');
  }

  return id;
}

export function requireParam(c: Context, name: string): string {
  const value = c.req.param(name);
  if (!value) {
    throw new ValidationError(`Missing route parameter "${name}"`);
  }
  return value;
}
