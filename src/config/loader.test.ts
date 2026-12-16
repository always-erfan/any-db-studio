import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from './loader';

const schemaUrl = pathToFileURL(
  fileURLToPath(new URL('./schema.ts', import.meta.url))
).href;

describe('loadConfig', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'any-db-studio-config-'));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function writeConfig(name: string, contents: string): string {
    const file = join(directory, name);
    writeFileSync(file, contents, 'utf8');
    return file;
  }

  it('loads a default-exported config', async () => {
    const file = writeConfig(
      'studio.config.mjs',
      `export default {
        adapter: 'sqlite',
        connection: { filename: './app.db' },
      };`
    );

    const config = await loadConfig(file);

    expect(config.adapter).toBe('sqlite');
    expect(config.connection).toEqual({ filename: './app.db' });
  });

  it('loads a config that calls defineConfig without exporting it', async () => {
    const file = writeConfig(
      'studio.config.ts',
      `import { defineConfig } from ${JSON.stringify(schemaUrl)};

      defineConfig({
        adapter: 'sqlite',
        connection: { filename: './app.db' },
        studio: { port: 4123 },
      });`
    );

    const config = await loadConfig(file);

    expect(config.adapter).toBe('sqlite');
    expect(config.studio?.port).toBe(4123);
  });

  it('explains when the config has no default export', async () => {
    const file = writeConfig(
      'studio.config.mjs',
      `export const adapter = 'sqlite';`
    );

    await expect(loadConfig(file)).rejects.toThrow(
      /export default defineConfig/
    );
  });

  it('reports validation errors for invalid configs', async () => {
    const file = writeConfig(
      'studio.config.mjs',
      `export default {
        adapter: 'sqlite',
        connection: {},
      };`
    );

    await expect(loadConfig(file)).rejects.toThrow(/Failed to load config/);
  });
});
