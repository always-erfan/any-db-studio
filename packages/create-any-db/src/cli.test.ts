import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatDisplayPath, parseCliArgs } from './cli';

describe('formatDisplayPath', () => {
  it('shows paths inside the working directory as relative', () => {
    expect(formatDisplayPath('/work/app/studio.config.ts', '/work/app')).toBe(
      'studio.config.ts'
    );
    expect(
      formatDisplayPath('/work/app/server/studio.config.ts', '/work/app')
    ).toBe(join('server', 'studio.config.ts'));
  });

  it('keeps absolute paths for files outside the working directory', () => {
    expect(formatDisplayPath('/work/other/studio.config.ts', '/work/app')).toBe(
      '/work/other/studio.config.ts'
    );
  });
});

describe('parseCliArgs', () => {
  it('uses install enabled and no prompts by default', () => {
    expect(parseCliArgs([])).toEqual({
      install: true,
      force: false,
      help: false,
      version: false,
    });
  });

  it('parses directory, adapter, package manager and flags', () => {
    expect(
      parseCliArgs([
        './app',
        '--adapter',
        'sqlserver',
        '--no-install',
        '--force',
        '--package-manager',
        'pnpm',
      ])
    ).toEqual({
      directory: './app',
      adapter: 'sqlserver',
      install: false,
      force: true,
      packageManager: 'pnpm',
      help: false,
      version: false,
    });
  });

  it('supports short options', () => {
    expect(
      parseCliArgs(['demo', '-a', 'mongodb', '-p', 'yarn', '-f', '-h', '-v'])
    ).toMatchObject({
      directory: 'demo',
      adapter: 'mongodb',
      packageManager: 'yarn',
      force: true,
      help: true,
      version: true,
    });
  });

  it('rejects invalid values and extra positional arguments', () => {
    expect(() => parseCliArgs(['--adapter', 'oracle'])).toThrow(
      /Invalid adapter: oracle/
    );
    expect(() => parseCliArgs(['--package-manager', 'deno'])).toThrow(
      /Invalid package manager: deno/
    );
    expect(() => parseCliArgs(['one', 'two'])).toThrow(
      /Expected at most one target directory/
    );
  });
});
