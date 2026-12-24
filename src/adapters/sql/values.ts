export function normalizeBigInt(value: unknown): unknown {
  if (typeof value === 'bigint') {
    return value >= BigInt(Number.MIN_SAFE_INTEGER) &&
      value <= BigInt(Number.MAX_SAFE_INTEGER)
      ? Number(value)
      : value.toString();
  }

  if (Array.isArray(value)) {
    return value.map(normalizeBigInt);
  }

  if (
    value !== null &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        normalizeBigInt(item),
      ])
    );
  }

  return value;
}

export function normalizeRow(
  row: Record<string, unknown>
): Record<string, unknown> {
  return normalizeBigInt(row) as Record<string, unknown>;
}
