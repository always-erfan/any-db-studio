import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DuckDBAdapter } from './adapter';

describe('DuckDBAdapter', () => {
  let adapter: DuckDBAdapter;

  beforeEach(async () => {
    adapter = new DuckDBAdapter({ path: ':memory:' });
    await adapter.connect();

    await adapter.executeRaw('CREATE SEQUENCE users_id_seq');
    await adapter.executeRaw(`
      CREATE TABLE users (
        id BIGINT PRIMARY KEY DEFAULT nextval('users_id_seq'),
        name VARCHAR NOT NULL,
        email VARCHAR UNIQUE,
        age INTEGER
      )
    `);
    await adapter.executeRaw(`
      CREATE TABLE posts (
        id BIGINT PRIMARY KEY,
        user_id BIGINT REFERENCES users(id)
      )
    `);
    await adapter.executeRaw(`
      CREATE TABLE memberships (
        tenant_id BIGINT NOT NULL,
        user_id BIGINT NOT NULL,
        role VARCHAR NOT NULL DEFAULT 'member',
        PRIMARY KEY (tenant_id, user_id)
      )
    `);
    await adapter.executeRaw(`
      CREATE TABLE defaults_only (
        id BIGINT PRIMARY KEY DEFAULT nextval('users_id_seq'),
        label VARCHAR NOT NULL DEFAULT 'x'
      )
    `);
  });

  afterEach(async () => {
    await adapter.disconnect();
  });

  it('connects and reports capabilities', () => {
    expect(adapter.isConnected()).toBe(true);
    expect(adapter.getCapabilities()).toMatchObject({
      rawQueries: true,
      foreignKeys: true,
      schemas: true,
    });
  });

  it('lists tables and introspects columns, keys and foreign keys', async () => {
    const tables = await adapter.listTables();
    expect(tables.map((table) => table.name)).toEqual([
      'defaults_only',
      'memberships',
      'posts',
      'users',
    ]);

    const users = await adapter.getTable('users');
    expect(users?.schema).toBe('main');
    expect(users?.primaryKeys).toEqual(['id']);
    expect(users?.columns.map((column) => column.name)).toEqual([
      'id',
      'name',
      'email',
      'age',
    ]);
    expect(users?.columns.find((column) => column.name === 'name')).toMatchObject(
      { nullable: false, type: 'VARCHAR' }
    );

    const posts = await adapter.getTable('posts');
    expect(
      posts?.columns.find((column) => column.name === 'user_id')?.foreignKey
    ).toEqual({ table: 'main.users', column: 'id' });
  });

  it('inserts, reads, updates and deletes records with defaults', async () => {
    const inserted = await adapter.insertRecord('users', {
      name: 'Ada',
      email: 'ada@example.com',
      age: 36,
    });
    expect(inserted).toMatchObject({
      id: 1,
      name: 'Ada',
      email: 'ada@example.com',
      age: 36,
    });

    const fetched = await adapter.getRecordById('users', inserted.id);
    expect(fetched).toMatchObject({ name: 'Ada' });

    const updated = await adapter.updateRecord('users', inserted.id, {
      age: 37,
    });
    expect(updated).toMatchObject({ id: 1, age: 37 });

    const defaults = await adapter.insertRecord('defaults_only', {});
    expect(defaults).toMatchObject({ id: 2, label: 'x' });

    await adapter.deleteRecord('users', inserted.id);
    expect(await adapter.getRecordById('users', inserted.id)).toBeNull();
    await expect(
      adapter.deleteRecord('users', inserted.id)
    ).rejects.toThrow(/Record not found/);
  });

  it('paginates, sorts, filters and searches records', async () => {
    await adapter.insertRecord('users', {
      name: 'Grace',
      email: 'grace@example.com',
      age: 46,
    });
    await adapter.insertRecord('users', {
      name: 'Ada',
      email: 'ada@example.com',
      age: 36,
    });
    await adapter.insertRecord('users', {
      name: 'Linus',
      email: 'linus@example.com',
      age: 55,
    });

    const page = await adapter.getRecords('users', {
      limit: 1,
      offset: 1,
      sort: [{ field: 'name', direction: 'desc' }],
    });
    expect(page.total).toBe(3);
    expect(page.data).toHaveLength(1);
    expect(page.data[0]).toMatchObject({ name: 'Grace' });

    const searched = await adapter.getRecords('users', {
      filter: [{ field: 'age', operator: 'gte', value: 45 }],
      search: 'linus',
      searchFields: ['name', 'email'],
    });
    expect(searched.total).toBe(1);
    expect(searched.data[0]).toMatchObject({ name: 'Linus' });
  });

  it('supports composite primary keys', async () => {
    const inserted = await adapter.insertRecord('memberships', {
      tenant_id: 1,
      user_id: 2,
      role: 'admin',
    });
    expect(inserted).toMatchObject({ tenant_id: 1, user_id: 2 });

    const key = { tenant_id: 1, user_id: 2 };
    expect(await adapter.getRecordById('memberships', key)).toMatchObject({
      role: 'admin',
    });

    const updated = await adapter.updateRecord('memberships', key, {
      role: 'owner',
    });
    expect(updated).toMatchObject({ role: 'owner' });

    await adapter.deleteRecord('memberships', key);
    expect(await adapter.getRecordById('memberships', key)).toBeNull();
  });

  it('executes raw read and write queries with JSON-safe numbers', async () => {
    const write = await adapter.executeRaw(
      "INSERT INTO users (name, email) VALUES ('Alan', 'alan@example.com')"
    );
    expect(write).toEqual({ data: [], rowCount: 1 });

    const read = await adapter.executeRaw('SELECT name FROM users');
    expect(read.rowCount).toBe(1);
    expect(read.data).toEqual([{ name: 'Alan' }]);
    expect(read.fields).toEqual(['name']);

    const count = await adapter.executeRaw(
      'SELECT COUNT(*) AS count FROM users'
    );
    expect(count.data).toEqual([{ count: 1 }]);
    expect(typeof count.data[0]?.count).toBe('number');
  });

  it('rejects unknown tables', async () => {
    expect(await adapter.getTable('missing')).toBeNull();
    await expect(adapter.getRecords('missing')).rejects.toThrow(/missing/);
  });
});
