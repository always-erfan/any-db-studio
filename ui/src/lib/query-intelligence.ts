import type { Completion } from '@codemirror/autocomplete';
import type { SQLNamespace } from '@codemirror/lang-sql';
import type { AdapterType, ColumnInfo, TableInfo } from './types';

export type SqlIntelligenceKey =
  | 'postgresql'
  | 'mysql'
  | 'sqlite'
  | 'sqlserver'
  | 'duckdb'
  | 'standard';

export interface SqlFunctionSuggestion {
  label: string;
  detail: string;
}

export interface SqlIntelligence {
  dialectKey: SqlIntelligenceKey;
  dialectLabel: string;
  schema?: SQLNamespace;
  defaultSchema?: string;
  tableCount: number;
  columnCount: number;
}

export interface ReferencedTable {
  table: TableInfo;
  alias?: string;
}

type SqlToken =
  | {
      kind: 'word';
      value: string;
      start: number;
      end: number;
      quoted: boolean;
    }
  | {
      kind: 'symbol';
      value: string;
      start: number;
      end: number;
      quoted: false;
    };

const WORD_START = /[\p{L}_]/u;
const WORD_PART = /[\p{L}\p{N}_$]/u;
const DIGIT = /[0-9]/;
const CURSOR_WORD = /[\p{L}\p{N}_$]*$/u;

const TABLE_INTRODUCERS = new Set(['from', 'join', 'update', 'into']);
const TABLE_QUALIFIERS = new Set(['only', 'lateral']);

const NON_ALIAS_KEYWORDS = new Set([
  'where',
  'group',
  'having',
  'order',
  'limit',
  'offset',
  'fetch',
  'for',
  'union',
  'intersect',
  'except',
  'returning',
  'on',
  'using',
  'join',
  'inner',
  'left',
  'right',
  'full',
  'outer',
  'cross',
  'natural',
  'set',
  'values',
  'value',
  'default',
  'into',
  'from',
  'select',
  'insert',
  'update',
  'delete',
  'merge',
  'when',
  'then',
  'else',
  'end',
  'and',
  'or',
  'not',
  'null',
  'is',
  'in',
  'like',
  'ilike',
  'between',
  'exists',
  'case',
  'as',
  'window',
  'qualify',
  'conflict',
  'do',
  'nothing',
  'tablesample',
  'lateral',
  'only',
]);

const DEFAULT_SCHEMAS: Partial<Record<SqlIntelligenceKey, string>> = {
  postgresql: 'public',
  sqlserver: 'dbo',
  duckdb: 'main',
};

const DIALECT_LABELS: Record<SqlIntelligenceKey, string> = {
  postgresql: 'PostgreSQL',
  mysql: 'MySQL',
  sqlite: 'SQLite',
  sqlserver: 'SQL Server',
  duckdb: 'DuckDB',
  standard: 'Standard SQL',
};

const COMMON_FUNCTIONS: readonly SqlFunctionSuggestion[] = [
  { label: 'abs', detail: '(number) → number' },
  { label: 'avg', detail: '(expression) → average' },
  { label: 'ceil', detail: '(number) → integer' },
  { label: 'ceiling', detail: '(number) → integer' },
  { label: 'char_length', detail: '(text) → integer' },
  { label: 'coalesce', detail: '(value, ...) → first non-null' },
  { label: 'concat', detail: '(value, ...) → text' },
  { label: 'count', detail: '(expression) → integer' },
  { label: 'floor', detail: '(number) → integer' },
  { label: 'length', detail: '(text) → integer' },
  { label: 'lower', detail: '(text) → text' },
  { label: 'max', detail: '(expression) → value' },
  { label: 'min', detail: '(expression) → value' },
  { label: 'nullif', detail: '(value1, value2) → value' },
  { label: 'round', detail: '(number, digits?) → number' },
  { label: 'sum', detail: '(expression) → number' },
  { label: 'trim', detail: '(text) → text' },
  { label: 'upper', detail: '(text) → text' },
];

const DIALECT_FUNCTIONS: Record<
  SqlIntelligenceKey,
  readonly SqlFunctionSuggestion[]
> = {
  postgresql: [
    { label: 'array_agg', detail: '(expression) → array' },
    { label: 'date_trunc', detail: '(field, source) → timestamp' },
    { label: 'extract', detail: '(field FROM source) → numeric' },
    { label: 'gen_random_uuid', detail: '() → uuid' },
    { label: 'greatest', detail: '(value, ...) → value' },
    { label: 'json_agg', detail: '(expression) → json' },
    { label: 'jsonb_build_object', detail: '(key, value, ...) → jsonb' },
    { label: 'least', detail: '(value, ...) → value' },
    { label: 'now', detail: '() → timestamp with time zone' },
    {
      label: 'regexp_replace',
      detail: '(source, pattern, replacement, flags?) → text',
    },
    { label: 'split_part', detail: '(text, delimiter, field) → text' },
    { label: 'string_agg', detail: '(expression, delimiter) → text' },
    { label: 'to_char', detail: '(value, format) → text' },
    { label: 'to_date', detail: '(text, format) → date' },
    { label: 'to_timestamp', detail: '(text, format) → timestamp' },
    { label: 'unnest', detail: '(array) → setof element' },
  ],
  mysql: [
    { label: 'concat_ws', detail: '(separator, value, ...) → text' },
    { label: 'curdate', detail: '() → date' },
    { label: 'date_add', detail: '(date, INTERVAL expr unit) → date' },
    { label: 'date_format', detail: '(date, format) → text' },
    { label: 'datediff', detail: '(date1, date2) → integer' },
    { label: 'find_in_set', detail: '(value, list) → integer' },
    { label: 'from_unixtime', detail: '(unix_timestamp) → datetime' },
    { label: 'group_concat', detail: '(expression) → text' },
    { label: 'ifnull', detail: '(value, fallback) → value' },
    { label: 'json_array', detail: '(value, ...) → json' },
    { label: 'json_extract', detail: '(json, path) → value' },
    { label: 'json_object', detail: '(key, value, ...) → json' },
    { label: 'last_insert_id', detail: '() → integer' },
    { label: 'now', detail: '() → datetime' },
    {
      label: 'regexp_replace',
      detail: '(expression, pattern, replacement) → text',
    },
    { label: 'str_to_date', detail: '(text, format) → date' },
    { label: 'substring_index', detail: '(text, delimiter, count) → text' },
    { label: 'timestampdiff', detail: '(unit, date1, date2) → integer' },
    { label: 'unix_timestamp', detail: '() → integer' },
    { label: 'uuid', detail: '() → text' },
  ],
  sqlite: [
    { label: 'changes', detail: '() → integer' },
    { label: 'date', detail: '(timestring, modifier, ...) → text' },
    { label: 'datetime', detail: '(timestring, modifier, ...) → text' },
    { label: 'group_concat', detail: '(expression, separator?) → text' },
    { label: 'ifnull', detail: '(value, fallback) → value' },
    { label: 'iif', detail: '(condition, then, else) → value' },
    { label: 'instr', detail: '(text, substring) → integer' },
    { label: 'json_array', detail: '(value, ...) → text' },
    { label: 'json_each', detail: '(json, path?) → rows' },
    { label: 'json_extract', detail: '(json, path) → value' },
    { label: 'json_group_array', detail: '(value) → text' },
    { label: 'json_group_object', detail: '(name, value) → text' },
    { label: 'json_object', detail: '(key, value, ...) → text' },
    { label: 'json_valid', detail: '(json) → integer' },
    { label: 'julianday', detail: '(timestring) → real' },
    { label: 'last_insert_rowid', detail: '() → integer' },
    { label: 'printf', detail: '(format, value, ...) → text' },
    { label: 'randomblob', detail: '(n) → blob' },
    { label: 'sqlite_version', detail: '() → text' },
    {
      label: 'strftime',
      detail: '(format, timestring, modifier, ...) → text',
    },
    { label: 'substr', detail: '(text, start, length?) → text' },
    { label: 'time', detail: '(timestring, modifier, ...) → text' },
    { label: 'total', detail: '(expression) → real' },
    { label: 'unixepoch', detail: '(timestring, modifier, ...) → integer' },
  ],
  sqlserver: [
    { label: 'dateadd', detail: '(datepart, number, date) → date' },
    { label: 'datediff', detail: '(datepart, start, end) → integer' },
    { label: 'format', detail: '(value, format, culture?) → nvarchar' },
    { label: 'getdate', detail: '() → datetime' },
    { label: 'isnull', detail: '(value, replacement) → value' },
    { label: 'json_value', detail: '(json, path) → nvarchar' },
    { label: 'openjson', detail: '(json, path?) → rows' },
    { label: 'string_split', detail: '(string, separator) → rows' },
    { label: 'try_cast', detail: '(value AS type) → value' },
    { label: 'try_convert', detail: '(type, value) → value' },
  ],
  duckdb: [
    { label: 'array_agg', detail: '(expression) → list' },
    { label: 'date_trunc', detail: '(part, timestamp) → timestamp' },
    { label: 'epoch_ms', detail: '(milliseconds) → timestamp' },
    { label: 'greatest', detail: '(value, ...) → value' },
    { label: 'least', detail: '(value, ...) → value' },
    { label: 'list', detail: '(expression) → list' },
    { label: 'now', detail: '() → timestamp with time zone' },
    { label: 'regexp_matches', detail: '(string, pattern) → bool' },
    {
      label: 'regexp_replace',
      detail: '(string, pattern, replacement) → text',
    },
    { label: 'strftime', detail: '(timestamp, format) → text' },
    { label: 'string_agg', detail: '(expression, separator) → text' },
    { label: 'strptime', detail: '(text, format) → timestamp' },
    { label: 'unnest', detail: '(list) → setof element' },
  ],
  standard: [],
};

export function sqlIntelligenceKey(
  adapter: AdapterType | undefined
): SqlIntelligenceKey {
  switch (adapter) {
    case 'postgresql':
      return 'postgresql';
    case 'mysql':
      return 'mysql';
    case 'sqlite':
    case 'libsql':
      return 'sqlite';
    case 'sqlserver':
      return 'sqlserver';
    case 'duckdb':
      return 'duckdb';
    default:
      return 'standard';
  }
}

export function sqlDialectLabel(adapter: AdapterType | undefined): string {
  return DIALECT_LABELS[sqlIntelligenceKey(adapter)];
}

export function sqlFunctionSuggestions(
  dialectKey: SqlIntelligenceKey
): SqlFunctionSuggestion[] {
  const seen = new Set<string>();
  const result: SqlFunctionSuggestion[] = [];

  for (const suggestion of [
    ...DIALECT_FUNCTIONS[dialectKey],
    ...COMMON_FUNCTIONS,
  ]) {
    const key = suggestion.label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(suggestion);
  }

  return result;
}

function columnCompletion(column: ColumnInfo): Completion {
  const hints = [
    column.type,
    column.primaryKey ? 'PK' : '',
    column.nullable ? '' : 'NOT NULL',
  ]
    .filter(Boolean)
    .join(' · ');

  const completion: Completion = {
    label: column.name,
    type: 'property',
  };

  if (hints) completion.detail = hints;
  if (column.primaryKey) completion.boost = 1;

  return completion;
}

function tableNamespace(table: TableInfo): SQLNamespace {
  const columns = table.columns.map(columnCompletion);
  const detail = `${columns.length} ${
    columns.length === 1 ? 'column' : 'columns'
  }`;

  return {
    self: {
      label: table.name,
      type: 'table',
      detail,
    },
    children: columns,
  };
}

function tableNamespaceMap(tables: TableInfo[]): SQLNamespace {
  return Object.fromEntries(
    tables.map((table) => [table.name, tableNamespace(table)])
  ) as SQLNamespace;
}

function sameName(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function chooseDefaultSchema(
  schemaNames: string[],
  groups: Map<string, TableInfo[]>,
  configuredSchema: string | undefined,
  dialectKey: SqlIntelligenceKey
): string {
  if (configuredSchema) {
    const configured = schemaNames.find((name) =>
      sameName(name, configuredSchema)
    );
    if (configured) return configured;
  }

  if (schemaNames.length === 1) return schemaNames[0];

  const preferred = DEFAULT_SCHEMAS[dialectKey];
  if (preferred) {
    const match = schemaNames.find((name) => sameName(name, preferred));
    if (match) return match;
  }

  let best = schemaNames[0];
  let bestCount = -1;

  for (const name of schemaNames) {
    const count = groups.get(name)?.length ?? 0;
    if (count > bestCount) {
      best = name;
      bestCount = count;
    }
  }

  return best;
}

function buildSchemaNamespace(
  tables: TableInfo[],
  configuredSchema: string | undefined,
  dialectKey: SqlIntelligenceKey
): { schema?: SQLNamespace; defaultSchema?: string } {
  if (tables.length === 0) return {};

  const grouped = new Map<string, TableInfo[]>();
  const withoutSchema: TableInfo[] = [];

  for (const table of tables) {
    if (!table.schema) {
      withoutSchema.push(table);
      continue;
    }
    const list = grouped.get(table.schema) ?? [];
    list.push(table);
    grouped.set(table.schema, list);
  }

  if (grouped.size === 0) {
    return { schema: tableNamespaceMap(withoutSchema) };
  }

  const schemaNames = [...grouped.keys()];
  const defaultSchema = chooseDefaultSchema(
    schemaNames,
    grouped,
    configuredSchema,
    dialectKey
  );

  const entries: [string, SQLNamespace][] = [];
  for (const table of withoutSchema) {
    entries.push([table.name, tableNamespace(table)]);
  }
  for (const [schemaName, schemaTables] of grouped) {
    entries.push([
      schemaName,
      {
        self: {
          label: schemaName,
          type: 'schema',
          detail: `${schemaTables.length} ${
            schemaTables.length === 1 ? 'table' : 'tables'
          }`,
        },
        children: tableNamespaceMap(schemaTables),
      },
    ]);
  }

  return {
    schema: Object.fromEntries(entries) as SQLNamespace,
    defaultSchema,
  };
}

export function buildSqlIntelligence(
  adapter: AdapterType | undefined,
  tables: TableInfo[],
  configuredSchema?: string
): SqlIntelligence {
  const dialectKey = sqlIntelligenceKey(adapter);
  const { schema, defaultSchema } = buildSchemaNamespace(
    tables,
    configuredSchema,
    dialectKey
  );

  return {
    dialectKey,
    dialectLabel: DIALECT_LABELS[dialectKey],
    schema,
    defaultSchema,
    tableCount: tables.length,
    columnCount: tables.reduce(
      (total, table) => total + table.columns.length,
      0
    ),
  };
}

function isWordStart(char: string): boolean {
  return WORD_START.test(char);
}

function isWordPart(char: string): boolean {
  return WORD_PART.test(char);
}

function tokenizeSql(
  sql: string,
  options: { hashComments?: boolean } = {}
): SqlToken[] {
  const tokens: SqlToken[] = [];
  const length = sql.length;
  let i = 0;

  while (i < length) {
    const char = sql[i];

    if (/\s/.test(char)) {
      i++;
      continue;
    }

    if (char === '-' && sql[i + 1] === '-') {
      i += 2;
      while (i < length && sql[i] !== '\n' && sql[i] !== '\r') i++;
      continue;
    }

    if (options.hashComments && char === '#') {
      i++;
      while (i < length && sql[i] !== '\n' && sql[i] !== '\r') i++;
      continue;
    }

    if (char === '/' && sql[i + 1] === '*') {
      i += 2;
      let depth = 1;
      while (i < length && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      continue;
    }

    if (char === "'") {
      i++;
      while (i < length) {
        const current = sql[i];
        if (current === '\\') {
          i += 2;
          continue;
        }
        if (current === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (char === '"' || char === '`' || char === '[') {
      const close = char === '[' ? ']' : char;
      const start = i;
      let value = '';
      i++;

      while (i < length) {
        const current = sql[i];
        if (current === close) {
          if (sql[i + 1] === close) {
            value += close;
            i += 2;
            continue;
          }
          i++;
          break;
        }
        value += current;
        i++;
      }

      tokens.push({
        kind: 'word',
        value,
        start,
        end: i,
        quoted: true,
      });
      continue;
    }

    if (char === '$') {
      const dollarQuote = /^(?:\$\$|\$[A-Za-z_][A-Za-z0-9_]*\$)/.exec(
        sql.slice(i)
      );
      if (dollarQuote) {
        const delimiter = dollarQuote[0];
        const close = sql.indexOf(delimiter, i + delimiter.length);
        i = close === -1 ? length : close + delimiter.length;
        continue;
      }
    }

    if (isWordStart(char)) {
      const start = i;
      i++;
      while (i < length && isWordPart(sql[i])) i++;
      tokens.push({
        kind: 'word',
        value: sql.slice(start, i),
        start,
        end: i,
        quoted: false,
      });
      continue;
    }

    if (DIGIT.test(char)) {
      i++;
      while (i < length && DIGIT.test(sql[i])) i++;
      continue;
    }

    tokens.push({
      kind: 'symbol',
      value: char,
      start: i,
      end: i + 1,
      quoted: false,
    });
    i++;
  }

  return tokens;
}

function tokensForStatementAt(
  tokens: SqlToken[],
  cursorPos: number
): SqlToken[] {
  let start = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.kind !== 'symbol' || token.value !== ';') continue;

    if (token.end <= cursorPos) {
      start = i + 1;
    } else if (token.start >= cursorPos) {
      return tokens.slice(start, i);
    }
  }

  return tokens.slice(start);
}

function isKeyword(token: SqlToken | undefined, keyword: string): boolean {
  return (
    token?.kind === 'word' &&
    !token.quoted &&
    token.value.toLowerCase() === keyword
  );
}

function isSymbol(token: SqlToken | undefined, symbol: string): boolean {
  return token?.kind === 'symbol' && token.value === symbol;
}

interface ParsedTableRef {
  schema?: string;
  name: string;
  alias?: string;
}

function skipTableQualifiers(tokens: SqlToken[], index: number): number {
  let current = index;
  while (
    tokens[current]?.kind === 'word' &&
    !tokens[current].quoted &&
    TABLE_QUALIFIERS.has(tokens[current].value.toLowerCase())
  ) {
    current++;
  }
  return current;
}

function readTablePath(
  tokens: SqlToken[],
  index: number
): { parts: string[]; next: number } | null {
  const first = tokens[index];
  if (first?.kind !== 'word' || !first.value) return null;

  const parts = [first.value];
  let current = index + 1;

  while (
    isSymbol(tokens[current], '.') &&
    tokens[current + 1]?.kind === 'word' &&
    tokens[current + 1].value
  ) {
    parts.push(tokens[current + 1].value);
    current += 2;
  }

  return { parts, next: current };
}

function readAlias(
  tokens: SqlToken[],
  index: number
): { alias?: string; next: number } {
  if (isKeyword(tokens[index], 'as')) {
    const target = tokens[index + 1];
    if (target?.kind === 'word' && target.value) {
      return { alias: target.value, next: index + 2 };
    }
    return { next: index + 1 };
  }

  const token = tokens[index];
  if (
    token?.kind === 'word' &&
    token.value &&
    (token.quoted || !NON_ALIAS_KEYWORDS.has(token.value.toLowerCase()))
  ) {
    return { alias: token.value, next: index + 1 };
  }

  return { next: index };
}

function parseTableReferences(tokens: SqlToken[]): ParsedTableRef[] {
  const references: ParsedTableRef[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const introducer = tokens[i];
    if (
      introducer.kind !== 'word' ||
      introducer.quoted ||
      !TABLE_INTRODUCERS.has(introducer.value.toLowerCase())
    ) {
      continue;
    }

    let cursor = i + 1;

    while (cursor < tokens.length) {
      cursor = skipTableQualifiers(tokens, cursor);
      const path = readTablePath(tokens, cursor);
      if (!path) break;

      const alias = readAlias(tokens, path.next);
      const name = path.parts[path.parts.length - 1];
      const schema =
        path.parts.length > 1
          ? path.parts[path.parts.length - 2]
          : undefined;

      references.push({ schema, name, alias: alias.alias });
      cursor = alias.next;

      if (!isSymbol(tokens[cursor], ',')) break;
      cursor++;
    }
  }

  return references;
}

function resolveTableReference(
  reference: ParsedTableRef,
  tables: TableInfo[],
  defaultSchema: string | undefined
): TableInfo[] {
  const matches = tables.filter(
    (table) =>
      sameName(table.name, reference.name) &&
      (!reference.schema ||
        !table.schema ||
        sameName(table.schema, reference.schema))
  );

  if (matches.length <= 1 || reference.schema || !defaultSchema) {
    return matches;
  }

  const preferred = matches.filter(
    (table) => table.schema && sameName(table.schema, defaultSchema)
  );

  return preferred.length > 0 ? preferred : matches;
}

export function extractReferencedTables(
  sql: string,
  cursorPos: number,
  tables: TableInfo[],
  options: { defaultSchema?: string; hashComments?: boolean } = {}
): ReferencedTable[] {
  if (tables.length === 0) return [];

  const tokens = tokensForStatementAt(tokenizeSql(sql, options), cursorPos);
  const references = parseTableReferences(tokens);
  const resolved: ReferencedTable[] = [];
  const seen = new Set<string>();

  for (const reference of references) {
    for (const table of resolveTableReference(
      reference,
      tables,
      options.defaultSchema
    )) {
      const key = `${table.schema ?? ''}\u0000${table.name}\u0000${
        reference.alias ?? ''
      }`;
      if (seen.has(key)) continue;
      seen.add(key);
      resolved.push({ table, alias: reference.alias });
    }
  }

  return resolved;
}

export function referencedColumnCompletions(
  sql: string,
  cursorPos: number,
  tables: TableInfo[],
  options: { defaultSchema?: string; hashComments?: boolean } = {}
): Completion[] {
  const references = extractReferencedTables(sql, cursorPos, tables, options);
  const completions: Completion[] = [];
  const seen = new Set<string>();

  for (const reference of references) {
    const owner =
      reference.alias ??
      (reference.table.schema
        ? `${reference.table.schema}.${reference.table.name}`
        : reference.table.name);

    for (const column of reference.table.columns) {
      const detail = [
        owner,
        column.type,
        column.primaryKey ? 'PK' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const key = `${column.name}\u0000${detail}`;
      if (seen.has(key)) continue;
      seen.add(key);

      completions.push({
        label: column.name,
        type: 'property',
        detail,
        boost: column.primaryKey ? 2 : 1,
      });
    }
  }

  return completions;
}

export function identifierAtCursor(
  sql: string,
  cursorPos: number
): { from: number; text: string } {
  const position = Math.max(0, Math.min(cursorPos, sql.length));
  const prefix = sql.slice(0, position);
  const match = CURSOR_WORD.exec(prefix);
  const text = match ? match[0] : '';

  return {
    from: position - text.length,
    text,
  };
}

export function isQualifiedIdentifierAt(
  sql: string,
  cursorPos: number
): boolean {
  const position = Math.max(0, Math.min(cursorPos, sql.length));
  const { from } = identifierAtCursor(sql, position);
  return /\.\s*$/.test(sql.slice(Math.max(0, from - 80), from));
}
