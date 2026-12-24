import { describe, expect, it } from 'vitest';
import { assembleTables } from './introspection';

describe('assembleTables', () => {
  it('merges columns, primary keys and foreign keys into table metadata', () => {
    const tables = assembleTables({
      tables: [
        { schema: 'public', name: 'users', rowEstimate: 42 },
        { schema: 'public', name: 'posts', rowEstimate: 7 },
      ],
      columns: [
        {
          schema: 'public',
          table: 'users',
          name: 'id',
          type: 'integer',
          nullable: false,
          defaultValue: 'nextval(...)',
        },
        {
          schema: 'public',
          table: 'users',
          name: 'email',
          type: 'text',
          nullable: false,
        },
        {
          schema: 'public',
          table: 'posts',
          name: 'id',
          type: 'integer',
          nullable: false,
        },
        {
          schema: 'public',
          table: 'posts',
          name: 'user_id',
          type: 'integer',
          nullable: false,
        },
      ],
      primaryKeys: [
        { schema: 'public', table: 'users', column: 'id' },
        { schema: 'public', table: 'posts', column: 'id' },
      ],
      foreignKeys: [
        {
          schema: 'public',
          table: 'posts',
          column: 'user_id',
          foreignSchema: 'public',
          foreignTable: 'users',
          foreignColumn: 'id',
        },
      ],
    });

    expect(tables).toHaveLength(2);
    expect(tables[0]).toMatchObject({
      schema: 'public',
      name: 'users',
      primaryKeys: ['id'],
      rowCount: 42,
      rowCountIsEstimate: true,
    });
    expect(tables[0].columns.map((column) => column.name)).toEqual([
      'id',
      'email',
    ]);
    expect(tables[0].columns[0]).toMatchObject({
      primaryKey: true,
      nullable: false,
      defaultValue: 'nextval(...)',
    });
    expect(tables[0].columns[1]).toMatchObject({
      primaryKey: false,
      foreignKey: undefined,
    });

    expect(tables[1].columns[1].foreignKey).toEqual({
      table: 'public.users',
      column: 'id',
    });
  });

  it('supports composite primary keys and tables without column metadata', () => {
    const tables = assembleTables({
      tables: [
        { schema: 'app', name: 'memberships', rowEstimate: 3 },
        { schema: 'app', name: 'empty', rowEstimate: Number.NaN },
      ],
      columns: [
        {
          schema: 'app',
          table: 'memberships',
          name: 'tenant_id',
          type: 'integer',
          nullable: false,
        },
        {
          schema: 'app',
          table: 'memberships',
          name: 'user_id',
          type: 'integer',
          nullable: false,
        },
      ],
      primaryKeys: [
        { schema: 'app', table: 'memberships', column: 'tenant_id' },
        { schema: 'app', table: 'memberships', column: 'user_id' },
      ],
      foreignKeys: [],
    });

    expect(tables[0].primaryKeys).toEqual(['tenant_id', 'user_id']);
    expect(
      tables[0].columns.every((column) => column.primaryKey)
    ).toBe(true);
    expect(tables[1]).toMatchObject({
      name: 'empty',
      columns: [],
      primaryKeys: [],
      rowCount: undefined,
      rowCountIsEstimate: true,
    });
  });

  it('omits negative row estimates', () => {
    const tables = assembleTables({
      tables: [{ schema: 'public', name: 'users', rowEstimate: -1 }],
      columns: [],
      primaryKeys: [],
      foreignKeys: [],
    });

    expect(tables[0].rowCount).toBeUndefined();
  });
});
