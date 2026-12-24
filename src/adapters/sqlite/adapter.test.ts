import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SQLiteAdapter } from './adapter';

describe('SQLiteAdapter', () => {
  let directory: string;
  let adapter: SQLiteAdapter;

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'any-db-studio-'));
    adapter = new SQLiteAdapter({ filename: join(directory, 'test.db') });
    await adapter.connect();

    await adapter.executeRaw(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE
      )
    `);
    await adapter.executeRaw(`
      CREATE TABLE memberships (
        tenant_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        PRIMARY KEY (tenant_id, user_id)
      )
    `);
  });

  afterEach(async () => {
    await adapter.disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  it('connects and reports capabilities', () => {
    expect(adapter.isConnected()).toBe(true);
    expect(adapter.getCapabilities()).toMatchObject({
      rawQueries: true,
      foreignKeys: true,
      schemas: false,
    });
  });

  it('lists tables and introspects columns', async () => {
    const tables = await adapter.listTables();
    expect(tables.map((table) => table.name)).toEqual([
      'memberships',
      'users',
    ]);

    const users = await adapter.getTable('users');
    expect(users?.primaryKeys).toEqual(['id']);
    expect(users?.columns.map((column) => column.name)).toEqual([
      'id',
      'name',
      'email',
    ]);
    expect(users?.columns[0]).toMatchObject({
      primaryKey: true,
      nullable: true,
    });
  });

  it('inserts, reads, updates and deletes records', async () => {
    const inserted = await adapter.insertRecord('users', {
      name: 'Ada',
      email: 'ada@example.com',
    });

    expect(inserted).toMatchObject({
      name: 'Ada',
      email: 'ada@example.com',
    });

    const id = inserted.id;
    expect(id).toBeDefined();

    const fetched = await adapter.getRecordById('users', id!);
    expect(fetched).toMatchObject({ id, name: 'Ada' });

    const updated = await adapter.updateRecord('users', id!, {
      name: 'Ada Lovelace',
    });
    expect(updated).toMatchObject({ name: 'Ada Lovelace' });

    await adapter.deleteRecord('users', id!);
    expect(await adapter.getRecordById('users', id!)).toBeNull();
  });

  it('paginates, sorts, filters and searches records', async () => {
    await adapter.insertRecord('users', {
      name: 'Grace',
      email: 'grace@example.com',
    });
    await adapter.insertRecord('users', {
      name: 'Ada',
      email: 'ada@example.com',
    });
    await adapter.insertRecord('users', {
      name: 'Linus',
      email: 'linus@example.com',
    });

    const page = await adapter.getRecords('users', {
      limit: 1,
      offset: 1,
      sort: [{ field: 'name', direction: 'desc' }],
    });

    expect(page.total).toBe(3);
    expect(page.limit).toBe(1);
    expect(page.offset).toBe(1);
    expect(page.data).toHaveLength(1);
    expect(page.data[0]).toMatchObject({ name: 'Grace' });

    const filtered = await adapter.getRecords('users', {
      filter: [{ field: 'name', operator: 'like', value: 'A%' }],
    });
    expect(filtered.total).toBe(1);

    const searched = await adapter.getRecords('users', {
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

    const fetched = await adapter.getRecordById('memberships', {
      tenant_id: 1,
      user_id: 2,
    });
    expect(fetched).toMatchObject({ role: 'admin' });

    const updated = await adapter.updateRecord(
      'memberships',
      { tenant_id: 1, user_id: 2 },
      { role: 'owner' }
    );
    expect(updated).toMatchObject({ role: 'owner' });

    await adapter.deleteRecord('memberships', {
      tenant_id: 1,
      user_id: 2,
    });
    expect(
      await adapter.getRecordById('memberships', {
        tenant_id: 1,
        user_id: 2,
      })
    ).toBeNull();
  });

  it('executes raw read and write queries', async () => {
    const write = await adapter.executeRaw(
      "INSERT INTO users (name, email) VALUES ('Alan', 'alan@example.com')"
    );
    expect(write).toEqual({ data: [], rowCount: 1 });

    const read = await adapter.executeRaw('SELECT name FROM users');
    expect(read.rowCount).toBe(1);
    expect(read.data).toEqual([{ name: 'Alan' }]);
    expect(read.fields).toEqual(['name']);
  });

  it('rejects unknown tables', async () => {
    expect(await adapter.getTable('missing')).toBeNull();
    await expect(adapter.getRecords('missing')).rejects.toThrow(
      /no such table/
    );
  });
});
