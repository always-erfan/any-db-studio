import type { AdapterType, TableInfo } from './types';

export interface AdapterMeta {
  label: string;
  queryTitle: string;
  queryKind: string;
  queryDescription: string;
  emptyQueryDescription: string;
  queryPlaceholder: string;
  quoteIdentifier(name: string): string;
  sampleQuery(tables: TableInfo[]): string;
}

function quoteDouble(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function quoteBacktick(name: string): string {
  return `\`${name.replace(/`/g, '``')}\``;
}

function sqlMeta(
  label: string,
  quoteIdentifier: (name: string) => string
): AdapterMeta {
  return {
    label,
    queryTitle: 'SQL',
    queryKind: 'statement',
    queryDescription:
      'Run arbitrary SQL against the connected database. Use it for migrations, aggregates and quick checks.',
    emptyQueryDescription:
      'Write a SQL statement and press Run, or load a sample query for the first table.',
    queryPlaceholder: 'SELECT * FROM users LIMIT 50;',
    quoteIdentifier,
    sampleQuery(tables) {
      const first = tables[0]?.name ?? 'your_table';
      return `SELECT * FROM ${quoteIdentifier(first)} LIMIT 50;`;
    },
  };
}

function quoteBracket(name: string): string {
  return `[${name.replace(/\]/g, ']]')}]`;
}

const postgresMeta = sqlMeta('PostgreSQL', quoteDouble);
const mysqlMeta = sqlMeta('MySQL', quoteBacktick);
const sqliteMeta = sqlMeta('SQLite', quoteDouble);
const libsqlMeta = sqlMeta('libSQL', quoteDouble);
const duckdbMeta = sqlMeta('DuckDB', quoteDouble);
const customMeta = sqlMeta('Custom', quoteDouble);
const unknownMeta = sqlMeta('Unknown', quoteDouble);

const sqlserverMeta: AdapterMeta = {
  label: 'SQL Server',
  queryTitle: 'SQL',
  queryKind: 'statement',
  queryDescription:
    'Run arbitrary T-SQL against the connected database. Use it for migrations, aggregates and quick checks.',
  emptyQueryDescription:
    'Write a T-SQL statement and press Run, or load a sample query for the first table.',
  queryPlaceholder: 'SELECT TOP 50 * FROM [users];',
  quoteIdentifier: quoteBracket,
  sampleQuery(tables) {
    const first = tables[0]?.name ?? 'your_table';
    return `SELECT TOP 50 * FROM ${quoteBracket(first)};`;
  },
};

const mongodbMeta: AdapterMeta = {
  label: 'MongoDB',
  queryTitle: 'Command',
  queryKind: 'JSON',
  queryDescription: 'Send JSON database commands directly to MongoDB.',
  emptyQueryDescription:
    'Write a JSON database command and press Run, or load a sample find command.',
  queryPlaceholder: '{ "find": "users", "limit": 50 }',
  quoteIdentifier: quoteDouble,
  sampleQuery(tables) {
    const first = tables[0]?.name ?? 'your_table';
    return JSON.stringify({ find: first, limit: 50 }, null, 2);
  },
};

export function adapterMeta(adapter: AdapterType | undefined): AdapterMeta {
  switch (adapter) {
    case 'postgresql':
      return postgresMeta;
    case 'mysql':
      return mysqlMeta;
    case 'sqlite':
      return sqliteMeta;
    case 'mongodb':
      return mongodbMeta;
    case 'sqlserver':
      return sqlserverMeta;
    case 'libsql':
      return libsqlMeta;
    case 'duckdb':
      return duckdbMeta;
    case 'custom':
      return customMeta;
    default:
      return unknownMeta;
  }
}
