import { describe, expect, it } from 'vitest';
import { ValidationError } from '../adapters/errors';
import {
  parseQueryOptions,
  parseRecordId,
  parseSearchFields,
  parseSort,
} from './validation';

describe('parseQueryOptions', () => {
  it('parses limits, sort expressions, JSON filters and search fields', () => {
    const options = parseQueryOptions({
      limit: '25',
      offset: '50',
      sort: 'name:asc,created_at:desc',
      filter: JSON.stringify([{ field: 'age', operator: 'gte', value: 18 }]),
      search: 'ada',
      searchFields: 'name,email',
    });

    expect(options).toEqual({
      limit: 25,
      offset: 50,
      sort: [
        { field: 'name', direction: 'asc' },
        { field: 'created_at', direction: 'desc' },
      ],
      filter: [{ field: 'age', operator: 'gte', value: 18 }],
      search: 'ada',
      searchFields: ['name', 'email'],
    });
  });

  it('accepts JSON arrays for sort and search fields', () => {
    expect(parseSort('[{"field":"name","direction":"desc"}]')).toEqual([
      { field: 'name', direction: 'desc' },
    ]);
    expect(parseSearchFields('["name","email"]')).toEqual([
      'name',
      'email',
    ]);
  });

  it('defaults sort direction to ascending', () => {
    expect(parseSort('name')).toEqual([
      { field: 'name', direction: 'asc' },
    ]);
  });

  it('rejects invalid sort directions and JSON payloads', () => {
    expect(() => parseSort('name:sideways')).toThrow(ValidationError);
    expect(() =>
      parseQueryOptions({ filter: 'not-json' })
    ).toThrow(ValidationError);
    expect(() =>
      parseQueryOptions({
        filter: JSON.stringify([{ field: 'age', operator: 'between', value: 1 }]),
      })
    ).toThrow();
  });

  it('validates limit bounds', () => {
    expect(() => parseQueryOptions({ limit: '0' })).toThrow();
    expect(() => parseQueryOptions({ limit: '1001' })).toThrow();
  });
});

describe('parseRecordId', () => {
  it('decodes URI components into scalar ids', () => {
    expect(parseRecordId('user%201')).toBe('user 1');
  });

  it('parses JSON object and array ids for composite or custom keys', () => {
    expect(
      parseRecordId(encodeURIComponent('{"tenant_id":1,"user_id":2}'))
    ).toEqual({ tenant_id: 1, user_id: 2 });
    expect(parseRecordId('%5B1%2C2%5D')).toEqual([1, 2]);
  });

  it('keeps the raw value for invalid percent-encoding', () => {
    expect(parseRecordId('bad%value')).toBe('bad%value');
  });

  it('rejects malformed JSON ids', () => {
    expect(() => parseRecordId('%7Bnot-json')).toThrow(ValidationError);
  });
});
