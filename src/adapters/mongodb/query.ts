import type { Filter, Sort } from 'mongodb';
import type {
  ColumnInfo,
  FilterCondition,
  QueryOptions,
  SortCondition,
} from '../types';

export type DocumentLike = Record<string, unknown>;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function filterValue(
  filter: FilterCondition,
  convertId?: (value: unknown) => unknown
): unknown {
  if (filter.field === '_id' && convertId) {
    return convertId(filter.value);
  }
  return filter.value;
}

function conditionFor(
  filter: FilterCondition,
  convertId?: (value: unknown) => unknown
): Filter<DocumentLike> | null {
  const value = filterValue(filter, convertId);

  switch (filter.operator) {
    case 'eq':
      return { [filter.field]: value } as Filter<DocumentLike>;
    case 'neq':
      return { [filter.field]: { $ne: value } } as Filter<DocumentLike>;
    case 'gt':
      return { [filter.field]: { $gt: value } } as Filter<DocumentLike>;
    case 'gte':
      return { [filter.field]: { $gte: value } } as Filter<DocumentLike>;
    case 'lt':
      return { [filter.field]: { $lt: value } } as Filter<DocumentLike>;
    case 'lte':
      return { [filter.field]: { $lte: value } } as Filter<DocumentLike>;
    case 'like':
    case 'ilike':
      return {
        [filter.field]: {
          $regex: escapeRegex(String(value)),
          $options: 'i',
        },
      } as Filter<DocumentLike>;
    case 'in': {
      const values = Array.isArray(value) ? value : [value];
      if (values.length === 0) {
        return { _id: { $in: [] } } as Filter<DocumentLike>;
      }
      return {
        [filter.field]: { $in: values },
      } as Filter<DocumentLike>;
    }
    case 'not_in': {
      const values = Array.isArray(value) ? value : [value];
      if (values.length === 0) return null;
      return {
        [filter.field]: { $nin: values },
      } as Filter<DocumentLike>;
    }
    case 'is_null':
      return { [filter.field]: null } as Filter<DocumentLike>;
    case 'is_not_null':
      return { [filter.field]: { $ne: null } } as Filter<DocumentLike>;
    default:
      return null;
  }
}

export function buildMongoFilter(
  options: QueryOptions = {},
  convertId?: (value: unknown) => unknown
): Filter<DocumentLike> {
  const clauses: Filter<DocumentLike>[] = [];

  for (const filter of options.filter ?? []) {
    const clause = conditionFor(filter, convertId);
    if (clause) clauses.push(clause);
  }

  const search = options.search?.trim();
  const searchFields = options.searchFields ?? [];

  if (search && searchFields.length > 0) {
    clauses.push({
      $or: searchFields.map((field) => ({
        [field]: {
          $regex: escapeRegex(search),
          $options: 'i',
        },
      })),
    } as Filter<DocumentLike>);
  }

  if (clauses.length === 0) return {};
  if (clauses.length === 1) return clauses[0];
  return { $and: clauses };
}

export function buildMongoSort(
  sort: SortCondition[] = []
): Sort {
  const result: Record<string, 1 | -1> = {};

  for (const condition of sort) {
    result[condition.field] = condition.direction === 'desc' ? -1 : 1;
  }

  return result as Sort;
}

export function describeValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (value instanceof Date) return 'date';
  if (Array.isArray(value)) return 'array';
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(value)) return 'binary';

  if (typeof value === 'object') {
    const bsonType = (value as { _bsontype?: string })._bsontype;
    if (bsonType) return bsonType.toLowerCase();

    const name = value.constructor?.name;
    return name && name !== 'Object' ? name.toLowerCase() : 'object';
  }

  return typeof value;
}

export function inferColumns(docs: DocumentLike[]): ColumnInfo[] {
  const types = new Map<string, Set<string>>();
  const occurrences = new Map<string, number>();

  for (const doc of docs) {
    for (const [key, value] of Object.entries(doc)) {
      const keyTypes = types.get(key) ?? new Set<string>();
      keyTypes.add(describeValue(value));
      types.set(key, keyTypes);
      occurrences.set(key, (occurrences.get(key) ?? 0) + (value === null ? 0 : 1));
    }
  }

  if (!types.has('_id')) {
    types.set('_id', new Set(['objectid']));
  }

  const orderedKeys = [
    '_id',
    ...Array.from(types.keys()).filter((key) => key !== '_id'),
  ];

  return orderedKeys.map((name) => {
    const typeSet = types.get(name) ?? new Set(['objectid']);

    return {
      name,
      type: Array.from(typeSet).join(' | '),
      nullable:
        name !== '_id' &&
        (docs.length === 0 ||
          (occurrences.get(name) ?? 0) < docs.length ||
          docs.some((doc) => doc[name] === null)),
      primaryKey: name === '_id',
    };
  });
}
