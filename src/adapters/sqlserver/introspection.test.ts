import { describe, expect, it } from 'vitest';
import { introspectTables, type SqlServerQuery } from './introspection';

describe('SQL Server introspection', () => {
  it('assembles tables, columns, primary keys and foreign keys', async () => {
    const query: SqlServerQuery = async <T>(sql: string): Promise<T[]> => {
      if (sql.includes('FROM sys.tables')) {
        return [
          { schema: 'dbo', name: 'users', row_estimate: '42' },
          { schema: 'dbo', name: 'posts', row_estimate: null },
        ] as T[];
      }
      if (sql.includes('FROM INFORMATION_SCHEMA.COLUMNS')) {
        return [
          {
            schema: 'dbo',
            table: 'users',
            name: 'id',
            type: 'int',
            is_nullable: 'NO',
            column_default: null,
          },
          {
            schema: 'dbo',
            table: 'users',
            name: 'email',
            type: 'nvarchar',
            is_nullable: 'YES',
            column_default: null,
          },
          {
            schema: 'dbo',
            table: 'posts',
            name: 'id',
            type: 'int',
            is_nullable: 'NO',
            column_default: null,
          },
          {
            schema: 'dbo',
            table: 'posts',
            name: 'user_id',
            type: 'int',
            is_nullable: 'YES',
            column_default: null,
          },
        ] as T[];
      }
      if (sql.includes("CONSTRAINT_TYPE = 'PRIMARY KEY'")) {
        return [
          { schema: 'dbo', table: 'users', column: 'id' },
          { schema: 'dbo', table: 'posts', column: 'id' },
        ] as T[];
      }
      if (sql.includes('FROM sys.foreign_keys')) {
        return [
          {
            schema: 'dbo',
            table: 'posts',
            column: 'user_id',
            foreign_schema: 'dbo',
            foreign_table: 'users',
            foreign_column: 'id',
          },
        ] as T[];
      }
      throw new Error(`Unexpected query: ${sql}`);
    };

    const tables = await introspectTables(query);

    expect(tables).toHaveLength(2);
    expect(tables[0]).toMatchObject({
      schema: 'dbo',
      name: 'users',
      primaryKeys: ['id'],
      rowCount: 42,
      rowCountIsEstimate: true,
    });
    expect(tables[0]?.columns[0]).toMatchObject({
      name: 'id',
      nullable: false,
      primaryKey: true,
    });
    expect(tables[1]).toMatchObject({
      name: 'posts',
      primaryKeys: ['id'],
      rowCount: undefined,
      rowCountIsEstimate: true,
    });
    expect(tables[1]?.columns[1].foreignKey).toEqual({
      table: 'dbo.users',
      column: 'id',
    });
  });
});
