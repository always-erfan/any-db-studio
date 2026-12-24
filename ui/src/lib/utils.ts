import { adapterMeta } from './adapters';
import type {
  AdapterType,
  ColumnInfo,
  FilterOperator,
  TableInfo,
} from './types';

export function cn(
  ...values: Array<string | false | null | undefined>
): string {
  return values.filter(Boolean).join(' ');
}

const numberFormatter = new Intl.NumberFormat('en-US');

const compactFormatter = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function formatNumber(value: number | undefined): string {
  if (value === undefined || Number.isNaN(value)) return '—';
  return numberFormatter.format(value);
}

export function formatCompact(value: number | undefined): string {
  if (value === undefined || Number.isNaN(value)) return '—';
  return compactFormatter.format(value);
}

export function formatRowCount(table: TableInfo): string {
  if (table.rowCount === undefined) return '—';
  return `${table.rowCountIsEstimate ? '~' : ''}${formatNumber(table.rowCount)}`;
}

export function formatDuration(milliseconds: number): string {
  if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`;
  return `${(milliseconds / 1000).toFixed(2)} s`;
}

export function tableLabel(table: TableInfo): string {
  return table.schema ? `${table.schema}.${table.name}` : table.name;
}

export function adapterLabel(adapter: AdapterType | undefined): string {
  return adapterMeta(adapter).label;
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function getRecordId(
  record: Record<string, unknown>,
  table: TableInfo
): unknown {
  const primaryKeys = table.primaryKeys;

  if (primaryKeys.length === 0) {
    return record._id ?? null;
  }

  if (primaryKeys.length === 1) {
    return record[primaryKeys[0]] ?? null;
  }

  const composite: Record<string, unknown> = {};
  for (const key of primaryKeys) {
    composite[key] = record[key];
  }
  return composite;
}

export type CellKind =
  | 'null'
  | 'boolean'
  | 'number'
  | 'object'
  | 'date'
  | 'string';

export interface CellDisplay {
  text: string;
  kind: CellKind;
  full: string;
}

const isoDatePattern = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

const dateFormatter = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function displayCell(value: unknown): CellDisplay {
  if (value === null || value === undefined) {
    return { text: 'NULL', kind: 'null', full: 'NULL' };
  }

  if (typeof value === 'boolean') {
    return {
      text: value ? 'true' : 'false',
      kind: 'boolean',
      full: String(value),
    };
  }

  if (typeof value === 'number' || typeof value === 'bigint') {
    return { text: String(value), kind: 'number', full: String(value) };
  }

  if (typeof value === 'object') {
    try {
      const json = JSON.stringify(value);
      return { text: json, kind: 'object', full: json };
    } catch {
      return {
        text: String(value),
        kind: 'object',
        full: String(value),
      };
    }
  }

  const text = String(value);

  if (isoDatePattern.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) {
      return {
        text: dateFormatter.format(date),
        kind: 'date',
        full: text,
      };
    }
  }

  return { text, kind: 'string', full: text };
}

export function isNumericType(type: string): boolean {
  return /int|serial|numeric|decimal|real|double|float|money|number/i.test(type);
}

export function isBooleanType(type: string): boolean {
  return /bool/i.test(type);
}

export function isJsonType(type: string): boolean {
  return /json|object|array|map|list/i.test(type);
}

export function isLongTextType(type: string): boolean {
  return /text|json|object|array/i.test(type);
}

export function columnPlaceholder(column: ColumnInfo): string {
  if (column.defaultValue !== undefined && column.defaultValue !== null) {
    return `default: ${String(column.defaultValue)}`;
  }
  if (column.nullable) return 'NULL';
  if (isBooleanType(column.type)) return 'true / false';
  if (isNumericType(column.type)) return '0';
  if (isJsonType(column.type)) return '{ ... }';
  return 'value';
}

export function parseFormValue(
  raw: string,
  column: ColumnInfo,
  isNull: boolean
): unknown {
  if (isNull) return null;
  if (raw === '') return '';

  if (isBooleanType(column.type)) {
    return raw === 'true';
  }

  if (isNumericType(column.type)) {
    const parsed = Number(raw);
    return Number.isNaN(parsed) ? raw : parsed;
  }

  if (isJsonType(column.type)) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  return raw;
}

export function summarizeRecord(
  record: Record<string, unknown>,
  table: TableInfo
): string {
  const parts: string[] = [];

  for (const key of table.primaryKeys.slice(0, 2)) {
    const value = record[key];
    if (value !== undefined && value !== null) {
      parts.push(`${key}=${String(value)}`);
    }
  }

  if (parts.length === 0 && record._id !== undefined) {
    parts.push(`_id=${String(record._id)}`);
  }

  return parts.join(', ') || 'this record';
}

export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

export function prettyJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function isSearchableType(type: string): boolean {
  return /char|text|string|uuid|enum|objectid/i.test(type);
}

function coerceFilterScalar(raw: string, column: ColumnInfo | undefined): unknown {
  if (!column) return raw;

  if (isBooleanType(column.type)) {
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return raw;
  }

  if (isNumericType(column.type)) {
    const parsed = Number(raw);
    return Number.isNaN(parsed) ? raw : parsed;
  }

  if (isJsonType(column.type)) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  return raw;
}

export function parseFilterValue(
  raw: string,
  operator: FilterOperator,
  column: ColumnInfo | undefined
): unknown {
  if (operator === 'is_null' || operator === 'is_not_null') {
    return undefined;
  }

  if (operator === 'in' || operator === 'not_in') {
    return raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => coerceFilterScalar(part, column));
  }

  return coerceFilterScalar(raw, column);
}

export function operatorNeedsValue(operator: FilterOperator): boolean {
  return operator !== 'is_null' && operator !== 'is_not_null';
}
