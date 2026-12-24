import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SQLiteAdapter } from '../adapters/sqlite';
import { createApp } from './app';

describe('createApp UI serving', () => {
  let uiDir: string;
  let adapter: SQLiteAdapter;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    uiDir = mkdtempSync(join(tmpdir(), 'any-db-studio-ui-'));
    mkdirSync(join(uiDir, 'assets'));
    writeFileSync(
      join(uiDir, 'index.html'),
      '<!doctype html><html><head><title>Studio</title></head><body><div id="root"></div></body></html>'
    );
    writeFileSync(join(uiDir, 'assets', 'app.js'), 'console.log("studio");');

    adapter = new SQLiteAdapter({ filename: ':memory:' });
    await adapter.connect();

    app = createApp({
      adapter,
      config: {
        adapter: 'sqlite',
        connection: { filename: ':memory:' },
        studio: { port: 3000, host: 'localhost', basePath: '/studio/' },
      },
      uiDir,
      version: '1.2.3',
    });
  });

  afterAll(async () => {
    await adapter.disconnect();
    rmSync(uiDir, { recursive: true, force: true });
  });

  it('serves the index with base tags under the configured base path', async () => {
    for (const path of ['/studio', '/studio/']) {
      const response = await app.request(path);
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain('<base href="/studio/">');
      expect(html).toContain(
        '<meta name="db-studio-base" content="/studio/">'
      );
    }
  });

  it('serves static assets and keeps API routes under the base path', async () => {
    const asset = await app.request('/studio/assets/app.js');
    expect(asset.status).toBe(200);
    expect(await asset.text()).toContain('console.log');

    const health = await app.request('/studio/api/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({
      status: 'ok',
      adapter: 'sqlite',
    });

    const missingApi = await app.request('/studio/api/missing');
    expect(missingApi.status).toBe(404);
    expect(await missingApi.json()).toMatchObject({
      error: { code: 'NOT_FOUND' },
    });
  });

  it('falls back to the UI for client-side routes', async () => {
    const response = await app.request('/studio/table/users');
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<div id="root"></div>');
  });
});
