import { describe, expect, it } from 'vitest';
import {
  buildMongoFilter,
  buildMongoSort,
  describeValue,
  inferColumns,
} from './query';

describe('buildMongoFilter', () => {
  it('returns an empty filter without options', () => {
    expect(buildMongoFilter()).toEqual({});
  });

  it('translates comparison operators', () => {
    expect(
      buildMongoFilter({
        filter: [
          { field: 'name', operator: 'eq', value: 'Ada' },
          { field: 'age', operator: 'gte', value: 18 },
          { field: 'age', operator: 'lt', value: 65 },
        ],
      })
    ).toEqual({
      $and: [
        { name: 'Ada' },
        { age: { $gte: 18 } },
        { age: { $lt: 65 } },
      ],
    });
  });

  it('translates in, null and like operators', () => {
    expect(
      buildMongoFilter({
        filter: [
          { field: 'role', operator: 'in', value: ['admin', 'user'] },
          { field: 'deletedAt', operator: 'is_null', value: undefined },
          { field: 'email', operator: 'ilike', value: 'a+b@example.com' },
        ],
      })
    ).toEqual({
      $and: [
        { role: { $in: ['admin', 'user'] } },
        { deletedAt: null },
        {
          email: {
            $regex: 'a\\+b@example\\.com',
            $options: 'i',
          },
        },
      ],
    });
  });

  it('matches nothing for an empty in list', () => {
    expect(
      buildMongoFilter({
        filter: [{ field: 'role', operator: 'in', value: [] }],
      })
    ).toEqual({ _id: { $in: [] } });
  });

  it('builds a search clause across fields', () => {
    expect(
      buildMongoFilter({
        search: 'ada',
        searchFields: ['name', 'email'],
      })
    ).toEqual({
      $or: [
        { name: { $regex: 'ada', $options: 'i' } },
        { email: { $regex: 'ada', $options: 'i' } },
      ],
    });
  });

  it('converts _id values when a converter is provided', () => {
    const converted = buildMongoFilter(
      { filter: [{ field: '_id', operator: 'eq', value: 'abc' }] },
      (value) => `converted:${String(value)}`
    );

    expect(converted).toEqual({ _id: 'converted:abc' });
  });
});

describe('buildMongoSort', () => {
  it('maps directions to mongo sort values', () => {
    expect(
      buildMongoSort([
        { field: 'name', direction: 'asc' },
        { field: 'createdAt', direction: 'desc' },
      ])
    ).toEqual({ name: 1, createdAt: -1 });
  });
});

describe('describeValue', () => {
  it('describes common BSON-like values', () => {
    expect(describeValue(null)).toBe('null');
    expect(describeValue(new Date())).toBe('date');
    expect(describeValue([])).toBe('array');
    expect(describeValue({ a: 1 })).toBe('object');
    expect(describeValue({ _bsontype: 'ObjectId' })).toBe('objectid');
    expect(describeValue('text')).toBe('string');
  });
});

describe('inferColumns', () => {
  it('unions keys and marks missing fields as nullable', () => {
    const columns = inferColumns([
      { _id: '1', name: 'Ada', age: 36 },
      { _id: '2', name: 'Grace', active: true },
    ]);

    expect(columns).toEqual([
      {
        name: '_id',
        type: 'string',
        nullable: false,
        primaryKey: true,
      },
      {
        name: 'name',
        type: 'string',
        nullable: false,
        primaryKey: false,
      },
      {
        name: 'age',
        type: 'number',
        nullable: true,
        primaryKey: false,
      },
      {
        name: 'active',
        type: 'boolean',
        nullable: true,
        primaryKey: false,
      },
    ]);
  });

  it('returns only _id for empty collections', () => {
    expect(inferColumns([])).toEqual([
      {
        name: '_id',
        type: 'objectid',
        nullable: false,
        primaryKey: true,
      },
    ]);
  });

  it('records null and mixed types', () => {
    const columns = inferColumns([
      { _id: '1', value: 1 },
      { _id: '2', value: null },
      { _id: '3', value: 'text' },
    ]);

    expect(columns.find((column) => column.name === 'value')).toMatchObject({
      type: 'number | null | string',
      nullable: true,
    });
  });
});
