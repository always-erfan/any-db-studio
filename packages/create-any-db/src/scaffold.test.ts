import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DATABASE_CHOICES,
  detectPackageManager,
  formatInstallCommands,
  getDatabaseChoice,
  getInstallCommands,
  resolveTargetDirectory,
  scaffoldProject,
  type CommandRunner,
} from './scaffold';

const tempDirectories: string[] = [];

function createTempDir(): string {
  const directory = mkdtempSync(join(tmpdir(), 'create-any-db-'));
  tempDirectories.push(directory);
  return directory;
}

const silentLogger = {
  info: () => undefined,
  warn: () => undefined,
  success: () => undefined,
};

afterEach(() => {
  for (const directory of tempDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('database choices', () => {
  it('offers every built-in adapter with its driver and config template', () => {
    expect(DATABASE_CHOICES.map((choice) => choice.value)).toEqual([
      'sqlite',
      'postgresql',
      'mysql',
      'sqlserver',
      'libsql',
      'duckdb',
      'mongodb',
    ]);

    expect(getDatabaseChoice('sqlite').driver).toBe('better-sqlite3');
    expect(getDatabaseChoice('postgresql').driver).toBe('pg');
    expect(getDatabaseChoice('mysql').driver).toBe('mysql2');
    expect(getDatabaseChoice('sqlserver').driver).toBe('mssql');
    expect(getDatabaseChoice('libsql').driver).toBe('@libsql/client');
    expect(getDatabaseChoice('duckdb').driver).toBe('@duckdb/node-api');
    expect(getDatabaseChoice('mongodb').driver).toBe('mongodb');

    for (const choice of DATABASE_CHOICES) {
      expect(choice.config).toContain(
        "import { defineConfig } from 'any-db-studio';"
      );
      expect(choice.config).toContain(`adapter: '${choice.value}'`);
      expect(choice.config).toContain('export default defineConfig({');
    }
  });
});

describe('resolveTargetDirectory', () => {
  it('defaults to the current directory for empty input', () => {
    const cwd = '/tmp/example-project';
    expect(resolveTargetDirectory('', cwd)).toBe(resolve(cwd));
    expect(resolveTargetDirectory('   ', cwd)).toBe(resolve(cwd));
    expect(resolveTargetDirectory('.', cwd)).toBe(resolve(cwd));
  });

  it('resolves relative, absolute and home-relative paths', () => {
    const cwd = '/tmp/example-project';
    expect(resolveTargetDirectory('apps/studio', cwd)).toBe(
      resolve(cwd, 'apps/studio')
    );
    expect(resolveTargetDirectory('/var/tmp/studio', cwd)).toBe(
      '/var/tmp/studio'
    );
    expect(resolveTargetDirectory('~/studio', cwd)).toBe(
      join(homedir(), 'studio')
    );
  });
});

describe('package managers', () => {
  it('detects lockfiles and packageManager field', () => {
    const npmDirectory = createTempDir();
    expect(detectPackageManager(npmDirectory)).toBe('npm');

    const pnpmDirectory = createTempDir();
    writeFileSync(join(pnpmDirectory, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
    expect(detectPackageManager(pnpmDirectory)).toBe('pnpm');

    const yarnDirectory = createTempDir();
    writeFileSync(join(yarnDirectory, 'yarn.lock'), '');
    expect(detectPackageManager(yarnDirectory)).toBe('yarn');

    const bunDirectory = createTempDir();
    writeFileSync(join(bunDirectory, 'bun.lockb'), '');
    expect(detectPackageManager(bunDirectory)).toBe('bun');

    const explicitDirectory = createTempDir();
    writeFileSync(join(explicitDirectory, 'pnpm-lock.yaml'), '');
    writeFileSync(
      join(explicitDirectory, 'package.json'),
      JSON.stringify({ packageManager: 'npm@11.0.0' })
    );
    expect(detectPackageManager(explicitDirectory)).toBe('npm');
  });

  it('builds install commands for every package manager', () => {
    expect(getInstallCommands('npm', 'mssql')).toEqual([
      {
        command: 'npm',
        args: [
          'install',
          '--save-dev',
          '--no-audit',
          '--no-fund',
          'any-db-studio',
        ],
      },
      {
        command: 'npm',
        args: ['install', '--no-audit', '--no-fund', 'mssql'],
      },
    ]);

    expect(getInstallCommands('pnpm', 'pg')).toEqual([
      { command: 'pnpm', args: ['add', '--save-dev', 'any-db-studio'] },
      { command: 'pnpm', args: ['add', 'pg'] },
    ]);

    expect(getInstallCommands('yarn', 'mongodb')).toEqual([
      { command: 'yarn', args: ['add', '--dev', 'any-db-studio'] },
      { command: 'yarn', args: ['add', 'mongodb'] },
    ]);

    expect(getInstallCommands('bun', '@libsql/client')).toEqual([
      { command: 'bun', args: ['add', '--dev', 'any-db-studio'] },
      { command: 'bun', args: ['add', '@libsql/client'] },
    ]);

    expect(formatInstallCommands(getInstallCommands('pnpm', 'pg'))).toBe(
      'pnpm add --save-dev any-db-studio && pnpm add pg'
    );
  });
});

describe('scaffoldProject', () => {
  it('creates a config, package.json and install plan in a new directory', () => {
    const cwd = createTempDir();
    const result = scaffoldProject({
      directory: 'new-app',
      adapter: 'sqlserver',
      cwd,
      install: false,
      logger: silentLogger,
    });

    expect(result.targetDir).toBe(join(cwd, 'new-app'));
    expect(result.configWritten).toBe(true);
    expect(result.packageJsonCreated).toBe(true);
    expect(result.installed).toBe(false);
    expect(result.packageManager).toBe('npm');
    expect(result.driver).toBe('mssql');
    expect(result.commands).toEqual(getInstallCommands('npm', 'mssql'));

    expect(readFileSync(result.configPath, 'utf8')).toContain(
      "adapter: 'sqlserver'"
    );
    expect(
      JSON.parse(readFileSync(join(result.targetDir, 'package.json'), 'utf8'))
    ).toEqual({
      name: 'new-app',
      version: '0.1.0',
      private: true,
      scripts: { 'db:studio': 'db-studio' },
    });
  });

  it('creates the data directory for local file databases', () => {
    const cwd = createTempDir();
    const result = scaffoldProject({
      directory: '.',
      adapter: 'sqlite',
      cwd,
      install: false,
      logger: silentLogger,
    });

    expect(result.targetDir).toBe(cwd);
    expect(result.dataDirectory).toBe(join(cwd, 'data'));
    expect(existsSync(join(cwd, 'data'))).toBe(true);
    expect(readFileSync(result.configPath, 'utf8')).toContain(
      "filename: './data/app.db'"
    );
  });

  it('keeps an existing config unless force is enabled', () => {
    const directory = createTempDir();
    const configPath = join(directory, 'studio.config.ts');
    writeFileSync(configPath, 'existing config\n');

    const skipped = scaffoldProject({
      directory,
      adapter: 'postgresql',
      install: false,
      logger: silentLogger,
    });
    expect(skipped.configWritten).toBe(false);
    expect(readFileSync(configPath, 'utf8')).toBe('existing config\n');

    const overwritten = scaffoldProject({
      directory,
      adapter: 'postgresql',
      install: false,
      force: true,
      logger: silentLogger,
    });
    expect(overwritten.configWritten).toBe(true);
    expect(readFileSync(configPath, 'utf8')).toContain(
      "adapter: 'postgresql'"
    );
  });

  it('leaves an existing package.json untouched', () => {
    const directory = createTempDir();
    const original = '{"name":"existing","scripts":{"dev":"vite"}}\n';
    writeFileSync(join(directory, 'package.json'), original);
    writeFileSync(join(directory, 'yarn.lock'), '');

    const result = scaffoldProject({
      directory,
      adapter: 'mysql',
      install: false,
      logger: silentLogger,
    });

    expect(result.packageJsonCreated).toBe(false);
    expect(result.packageManager).toBe('yarn');
    expect(readFileSync(join(directory, 'package.json'), 'utf8')).toBe(
      original
    );
  });

  it('runs install commands through the provided runner', () => {
    const cwd = createTempDir();
    const calls: Array<{ command: string; cwd: string }> = [];
    const runner: CommandRunner = (command, targetDir) => {
      calls.push({
        command: `${command.command} ${command.args.join(' ')}`,
        cwd: targetDir,
      });
    };

    const result = scaffoldProject({
      directory: 'server-app',
      adapter: 'sqlserver',
      cwd,
      install: true,
      packageManager: 'pnpm',
      runCommand: runner,
      logger: silentLogger,
    });

    expect(result.installed).toBe(true);
    expect(calls).toEqual([
      {
        command: 'pnpm add --save-dev any-db-studio',
        cwd: result.targetDir,
      },
      { command: 'pnpm add mssql', cwd: result.targetDir },
    ]);
  });

  it('reports manual install commands when installation fails', () => {
    const cwd = createTempDir();
    const failure: CommandRunner = () => {
      throw new Error('install failed');
    };

    expect(() =>
      scaffoldProject({
        directory: 'broken-app',
        adapter: 'mongodb',
        cwd,
        install: true,
        packageManager: 'npm',
        runCommand: failure,
        logger: silentLogger,
      })
    ).toThrow(/install failed[\s\S]*npm install --save-dev[\s\S]*mongodb/);
  });

  it('rejects a target path that is a file', () => {
    const directory = createTempDir();
    const filePath = join(directory, 'not-a-directory');
    writeFileSync(filePath, 'file');

    expect(() =>
      scaffoldProject({
        directory: filePath,
        adapter: 'sqlite',
        install: false,
        logger: silentLogger,
      })
    ).toThrow(/not a directory/);
  });
});

describe('data directory safety', () => {
  it('creates nested target directories', () => {
    const cwd = createTempDir();
    const target = join(cwd, 'nested', 'app');
    mkdirSync(join(cwd, 'nested'));
    const result = scaffoldProject({
      directory: target,
      adapter: 'duckdb',
      install: false,
      logger: silentLogger,
    });
    expect(result.targetDir).toBe(target);
    expect(existsSync(join(target, 'data'))).toBe(true);
  });
});
