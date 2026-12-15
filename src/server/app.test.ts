import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { SQLiteAdapter } from '../adapters/sqlite';

describe('createApp', () => {
  let adapter: SQLiteAdapter;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    adapter = new SQLiteAdapter({ filename: ':memory:' });
    await adapter.connect();
    await adapter.executeRaw(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        age INTEGER
      )
    `);

    app = createApp({
      adapter,
      config: {
        adapter: 'sqlite',
        connection: { filename: ':memory:' },
        studio: { port: 3000, host: 'localhost', basePath: '/' },
      },
      version: '0.1.0',
    });
  });

  afterAll(async () => {
    await adapter.disconnect();
  });

  it('reports health and info without leaking config secrets', async () => {
    const health = await app.request('/api/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({
      status: 'ok',
      adapter: 'sqlite',
    });

    const info = await app.request('/api/info');
    const body = (await info.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      name: 'any-db-studio',
      version: '0.1.0',
      adapter: 'sqlite',
      connected: true,
    });
    expect(JSON.stringify(body)).not.toContain('filename');
  });

  it('lists and describes tables', async () => {
    const list = await app.request('/api/tables');
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as {
      data: { name: string }[];
    };
    expect(listBody.data.map((table) => table.name)).toEqual(['users']);

    const table = await app.request('/api/tables/users');
    expect(table.status).toBe(200);
    const tableBody = (await table.json()) as {
      data: { primaryKeys: string[] };
    };
    expect(tableBody.data.primaryKeys).toEqual(['id']);

    const missing = await app.request('/api/tables/missing');
    expect(missing.status).toBe(404);
  });

  it('supports the full record lifecycle', async () => {
    const create = await app.request('/api/tables/users/records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ada',
        email: 'ada@example.com',
        age: 36,
      }),
    });
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: { id: number; name: string };
    };
    expect(created.data.name).toBe('Ada');

    const id = created.data.id;

    const read = await app.request(`/api/tables/users/records/${id}`);
    expect(read.status).toBe(200);

    const update = await app.request(`/api/tables/users/records/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ada Lovelace' }),
    });
    expect(update.status).toBe(200);
    expect(
      ((await update.json()) as { data: { name: string } }).data.name
    ).toBe('Ada Lovelace');

    const search = await app.request(
      `/api/tables/users/records?search=${encodeURIComponent(
        'lovelace'
      )}&searchFields=name`
    );
    expect(search.status).toBe(200);
    expect(
      ((await search.json()) as { total: number }).total
    ).toBe(1);

    const filter = await app.request(
      `/api/tables/users/records?filter=${encodeURIComponent(
        JSON.stringify([{ field: 'age', operator: 'gte', value: 30 }])
      )}&sort=name:asc&limit=5&offset=0`
    );
    expect(filter.status).toBe(200);
    expect(((await filter.json()) as { total: number }).total).toBe(1);

    const remove = await app.request(`/api/tables/users/records/${id}`, {
      method: 'DELETE',
    });
    expect(remove.status).toBe(200);

    const gone = await app.request(`/api/tables/users/records/${id}`);
    expect(gone.status).toBe(404);
  });

  it('executes raw queries', async () => {
    const response = await app.request('/api/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'SELECT 1 AS value' }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: [{ value: 1 }],
      rowCount: 1,
      fields: ['value'],
    });
  });

  it('returns useful errors for bad payloads', async () => {
    const invalidJson = await app.request('/api/tables/users/records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json',
    });
    expect(invalidJson.status).toBe(400);

    const invalidFilter = await app.request(
      '/api/tables/users/records?filter=not-json'
    );
    expect(invalidFilter.status).toBe(400);

    const notFound = await app.request('/api/does-not-exist');
    expect(notFound.status).toBe(404);
  });
});
