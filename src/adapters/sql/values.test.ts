import { describe, expect, it } from 'vitest';
import { normalizeBigInt, normalizeRow } from './values';

describe('normalizeBigInt', () => {
  it('converts safe BigInts to numbers and larger values to strings', () => {
    expect(normalizeBigInt(1n)).toBe(1);
    expect(normalizeBigInt(-42n)).toBe(-42);
    expect(normalizeBigInt(BigInt(Number.MAX_SAFE_INTEGER))).toBe(
      Number.MAX_SAFE_INTEGER
    );
    expect(normalizeBigInt(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toBe(
      '9007199254740992'
    );
  });

  it('normalizes nested arrays and plain objects without touching other values', () => {
    const row = {
      id: 7n,
      nested: { count: 9007199254740993n, values: [1n, 'text', null] },
      date: new Date('2026-01-01T00:00:00.000Z'),
    };

    expect(normalizeRow(row)).toEqual({
      id: 7,
      nested: { count: '9007199254740993', values: [1, 'text', null] },
      date: new Date('2026-01-01T00:00:00.000Z'),
    });
  });
});
