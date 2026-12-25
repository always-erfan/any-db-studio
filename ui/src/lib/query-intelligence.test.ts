import { describe, expect, it } from 'vitest';
import {
  buildSqlIntelligence,
  extractReferencedTables,
  identifierAtCursor,
  isQualifiedIdentifierAt,
  referencedColumnCompletions,
  sqlDialectLabel,
  sqlFunctionSuggestions,
  sqlIntelligenceKey,
} from './query-intelligence';
import type { ColumnInfo, TableInfo } from './types';

interface LooseCompletion {
  label: string;
  type?: string;
  detail?: string;
  boost?: number;
}

interface LooseNamespace {
  self?: LooseCompletion;
  children?: Record<string, LooseNamespace> | LooseCompletion[];
}

function column(
  name: string,
  type: string,
  options: Partial<ColumnInfo> = {}
): ColumnInfo {
  return {
    name,
    type,
    nullable: true,
    primaryKey: false,
    ...options,
  };
}

const users: TableInfo = {
  name: 'users',
  schema: 'public',
  columns: [
    column('id', 'integer', { nullable: false, primaryKey: true }),
    column('name', 'text'),
    column('email', 'text'),
  ],
  primaryKeys: ['id'],
};

const orders: TableInfo = {
  name: 'orders',
  schema: 'public',
  columns: [
    column('id', 'integer', { nullable: false, primaryKey: true }),
    column('user_id', 'integer', { nullable: false }),
    column('total', 'numeric'),
  ],
  primaryKeys: ['id'],
};

const auditUsers: TableInfo = {
  name: 'users',
  schema: 'audit',
  columns: [column('audit_event', 'text')],
  primaryKeys: [],
};

const analyticsLogs: TableInfo = {
  name: 'logs',
  schema: 'analytics',
  columns: [column('logged_at', 'timestamptz')],
  primaryKeys: [],
};

const allTables = [users, orders, auditUsers, analyticsLogs];

function names(value: unknown): string[] {
  return (value as LooseCompletion[]).map((item) => item.label);
}

describe('SQL dialect mapping', () => {
  it('maps adapters to SQL dialect keys and labels', () => {
    expect(sqlIntelligenceKey('postgresql')).toBe('postgresql');
    expect(sqlIntelligenceKey('duckdb')).toBe('duckdb');
    expect(sqlIntelligenceKey('mysql')).toBe('mysql');
    expect(sqlIntelligenceKey('sqlite')).toBe('sqlite');
    expect(sqlIntelligenceKey('libsql')).toBe('sqlite');
    expect(sqlIntelligenceKey('sqlserver')).toBe('sqlserver');
    expect(sqlIntelligenceKey('custom')).toBe('standard');
    expect(sqlIntelligenceKey(undefined)).toBe('standard');

    expect(sqlDialectLabel('postgresql')).toBe('PostgreSQL');
    expect(sqlDialectLabel('sqlserver')).toBe('SQL Server');
    expect(sqlDialectLabel('libsql')).toBe('SQLite');
  });

  it('provides deduplicated dialect functions', () => {
    const sqlite = sqlFunctionSuggestions('sqlite');
    const labels = sqlite.map((item) => item.label);
    expect(labels).toContain('json_extract');
    expect(labels).toContain('coalesce');
    expect(new Set(labels).size).toBe(labels.length);

    const postgres = sqlFunctionSuggestions('postgresql');
    expect(postgres.find((item) => item.label === 'array_agg')?.detail).toContain(
      'array'
    );
  });
});

describe('SQL schema intelligence', () => {
  it('groups tables by schema and exposes completions', () => {
    const intelligence = buildSqlIntelligence(
      'postgresql',
      allTables,
      'public'
    );
    const schema = intelligence.schema as unknown as Record<
      string,
      LooseNamespace
    >;

    expect(intelligence.dialectKey).toBe('postgresql');
    expect(intelligence.defaultSchema).toBe('public');
    expect(intelligence.tableCount).toBe(4);
    expect(intelligence.columnCount).toBe(8);
    expect(Object.keys(schema)).toEqual([
      'public',
      'audit',
      'analytics',
    ]);

    const publicSchema = schema.public;
    expect(publicSchema.self).toMatchObject({
      label: 'public',
      type: 'schema',
      detail: '2 tables',
    });

    const publicTables = publicSchema.children as Record<
      string,
      LooseNamespace
    >;
    expect(publicTables.users.self).toMatchObject({
      label: 'users',
      type: 'table',
      detail: '3 columns',
    });

    const userColumns = publicTables.users.children as LooseCompletion[];
    expect(userColumns[0]).toMatchObject({
      label: 'id',
      type: 'property',
      detail: 'integer · PK · NOT NULL',
      boost: 1,
    });
    expect(userColumns[1]).toMatchObject({
      label: 'name',
      type: 'property',
      detail: 'text',
    });
  });

  it('prefers the configured schema and falls back sensibly', () => {
    expect(
      buildSqlIntelligence('postgresql', allTables, 'audit').defaultSchema
    ).toBe('audit');

    expect(
      buildSqlIntelligence('postgresql', allTables).defaultSchema
    ).toBe('public');

    expect(
      buildSqlIntelligence('sqlserver', allTables).defaultSchema
    ).toBe('public');

    const sqlServerTables: TableInfo[] = [
      { ...users, schema: 'sales' },
      { ...orders, schema: 'dbo' },
    ];
    expect(
      buildSqlIntelligence('sqlserver', sqlServerTables).defaultSchema
    ).toBe('dbo');
  });

  it('returns a top-level table namespace when there are no schemas', () => {
    const plain: TableInfo[] = [
      { name: 'notes', columns: [column('body', 'text')], primaryKeys: [] },
    ];
    const intelligence = buildSqlIntelligence('sqlite', plain);
    const schema = intelligence.schema as unknown as Record<
      string,
      LooseNamespace
    >;

    expect(intelligence.defaultSchema).toBeUndefined();
    expect(schema.notes.self).toMatchObject({
      label: 'notes',
      type: 'table',
    });
    expect(names(schema.notes.children)).toEqual(['body']);
  });

  it('handles empty schemas', () => {
    const intelligence = buildSqlIntelligence('mysql', []);
    expect(intelligence.schema).toBeUndefined();
    expect(intelligence.defaultSchema).toBeUndefined();
    expect(intelligence.tableCount).toBe(0);
    expect(intelligence.columnCount).toBe(0);
  });
});

describe('referenced table and column intelligence', () => {
  it('finds referenced columns before and after FROM', () => {
    const sql = 'SELECT  FROM public.users u JOIN orders o ON u.id = o.user_id';
    const cursor = 'SELECT '.length;
    const completions = referencedColumnCompletions(
      sql,
      cursor,
      allTables,
      { defaultSchema: 'public' }
    );
    const detailByLabel = new Map(
      completions.map((item) => [item.label, item.detail])
    );

    expect([...detailByLabel.keys()]).toEqual(
      expect.arrayContaining(['id', 'name', 'email', 'user_id', 'total'])
    );
    expect(detailByLabel.get('email')).toContain('u');
    expect(detailByLabel.get('user_id')).toContain('o');
  });

  it('resolves unqualified and schema-qualified tables', () => {
    const unqualified = referencedColumnCompletions(
      'SELECT  FROM users WHERE ',
      'SELECT '.length,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(names(unqualified)).toEqual(['id', 'name', 'email']);
    expect(unqualified[0]?.detail).toContain('public.users');

    const qualified = referencedColumnCompletions(
      'SELECT  FROM audit.users WHERE ',
      'SELECT '.length,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(names(qualified)).toEqual(['audit_event']);
    expect(qualified[0]?.detail).toContain('audit.users');

    const defaultAudit = referencedColumnCompletions(
      'SELECT  FROM users WHERE ',
      'SELECT '.length,
      allTables,
      { defaultSchema: 'audit' }
    );
    expect(names(defaultAudit)).toEqual(['audit_event']);
  });

  it('supports joins, comma lists, updates, inserts and deletes', () => {
    const fromComma = referencedColumnCompletions(
      'SELECT  FROM users u, orders o',
      'SELECT '.length,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(names(fromComma)).toEqual(
      expect.arrayContaining(['name', 'user_id', 'total'])
    );

    const update = referencedColumnCompletions(
      'UPDATE "public"."users" SET  WHERE id = 1',
      'UPDATE "public"."users" SET '.length,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(names(update)).toEqual(['id', 'name', 'email']);

    const insert = referencedColumnCompletions(
      'INSERT INTO `mysqlapp`.`orders` () VALUES ()',
      'INSERT INTO `mysqlapp`.`orders` ('.length,
      [
        {
          ...orders,
          schema: 'mysqlapp',
        },
      ],
      { defaultSchema: 'mysqlapp', hashComments: true }
    );
    expect(names(insert)).toEqual(['id', 'user_id', 'total']);

    const remove = referencedColumnCompletions(
      'DELETE FROM [dbo].[users] WHERE ',
      'DELETE FROM [dbo].[users] WHERE '.length,
      [{ ...users, schema: 'dbo' }],
      { defaultSchema: 'dbo' }
    );
    expect(names(remove)).toEqual(['id', 'name', 'email']);
  });

  it('ignores tables from other statements, strings and comments', () => {
    const secondStatement =
      'SELECT  FROM orders; SELECT  FROM users';
    const cursor = 'SELECT  FROM orders; SELECT '.length;
    const second = referencedColumnCompletions(
      secondStatement,
      cursor,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(names(second)).toEqual(['id', 'name', 'email']);

    const withString = referencedColumnCompletions(
      "SELECT 'FROM users' FROM orders WHERE ",
      "SELECT 'FROM users' FROM orders WHERE ".length,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(names(withString)).toEqual(['id', 'user_id', 'total']);

    const withComments = referencedColumnCompletions(
      'SELECT * FROM orders -- FROM users\nWHERE ',
      'SELECT * FROM orders -- FROM users\nWHERE '.length,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(names(withComments)).toEqual(['id', 'user_id', 'total']);

    const withBlockComment = referencedColumnCompletions(
      'SELECT * /* FROM users */ FROM orders WHERE ',
      'SELECT * /* FROM users */ FROM orders WHERE '.length,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(names(withBlockComment)).toEqual(['id', 'user_id', 'total']);

    const withDollarQuote = referencedColumnCompletions(
      'SELECT $$FROM users$$ FROM orders WHERE ',
      'SELECT $$FROM users$$ FROM orders WHERE '.length,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(names(withDollarQuote)).toEqual(['id', 'user_id', 'total']);

    const withHashComment = referencedColumnCompletions(
      'SELECT * FROM orders # FROM users\nWHERE ',
      'SELECT * FROM orders # FROM users\nWHERE '.length,
      allTables,
      { defaultSchema: 'public', hashComments: true }
    );
    expect(names(withHashComment)).toEqual(['id', 'user_id', 'total']);
  });

  it('handles duplicate table names across schemas and self joins', () => {
    const refs = extractReferencedTables(
      'SELECT  FROM public.users u JOIN audit.users a ON true',
      'SELECT '.length,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(refs.map((ref) => `${ref.table.schema}.${ref.table.name}:${ref.alias}`)).toEqual([
      'public.users:u',
      'audit.users:a',
    ]);

    const selfJoin = referencedColumnCompletions(
      'SELECT  FROM users u JOIN users m ON u.id = m.id',
      'SELECT '.length,
      allTables,
      { defaultSchema: 'public' }
    );
    expect(selfJoin.filter((item) => item.label === 'id')).toHaveLength(2);
    expect(selfJoin.some((item) => item.detail?.startsWith('u ·'))).toBe(true);
    expect(selfJoin.some((item) => item.detail?.startsWith('m ·'))).toBe(true);
  });

  it('returns no references when there are no known tables', () => {
    expect(
      extractReferencedTables(
        'SELECT * FROM missing',
        15,
        allTables
      )
    ).toEqual([]);
  });
});

describe('cursor context helpers', () => {
  it('finds the identifier at the cursor', () => {
    expect(identifierAtCursor('SELECT u.i FROM users', 10)).toEqual({
      from: 9,
      text: 'i',
    });
    expect(identifierAtCursor('SELECT  FROM users', 7)).toEqual({
      from: 7,
      text: '',
    });
  });

  it('detects qualified identifier prefixes', () => {
    expect(isQualifiedIdentifierAt('SELECT u.i FROM users u', 10)).toBe(
      true
    );
    expect(isQualifiedIdentifierAt('SELECT u. FROM users u', 9)).toBe(true);
    expect(isQualifiedIdentifierAt('SELECT u. i FROM users u', 10)).toBe(
      true
    );
    expect(isQualifiedIdentifierAt('SELECT id FROM users u', 9)).toBe(false);
    expect(isQualifiedIdentifierAt('SELECT ' + 'x', 8)).toBe(false);
  });
});
