import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';

export type AdapterId =
  | 'sqlite'
  | 'postgresql'
  | 'mysql'
  | 'sqlserver'
  | 'libsql'
  | 'duckdb'
  | 'mongodb';

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

export interface DatabaseChoice {
  value: AdapterId;
  label: string;
  hint: string;
  driver: string;
  config: string;
  dataDirectory?: string;
}

export interface InstallCommand {
  command: string;
  args: string[];
}

export type CommandRunner = (command: InstallCommand, cwd: string) => void;

export interface ScaffoldLogger {
  info(message: string): void;
  warn(message: string): void;
  success(message: string): void;
}

export interface ScaffoldOptions {
  directory: string;
  adapter: AdapterId;
  cwd?: string;
  install?: boolean;
  force?: boolean;
  packageManager?: PackageManager;
  runCommand?: CommandRunner;
  logger?: ScaffoldLogger;
}

export interface ScaffoldResult {
  targetDir: string;
  configPath: string;
  configWritten: boolean;
  packageJsonCreated: boolean;
  dataDirectory?: string;
  packageManager: PackageManager;
  driver: string;
  installed: boolean;
  commands: InstallCommand[];
}

const PACKAGE_MANAGERS: readonly PackageManager[] = [
  'npm',
  'pnpm',
  'yarn',
  'bun',
];

function renderConfig(adapter: AdapterId, connection: string): string {
  return `import { defineConfig } from 'any-db-studio';

// Update these connection details for your database.
export default defineConfig({
  adapter: '${adapter}',
  connection: {
${connection}
  },
});
`;
}

export const DATABASE_CHOICES: readonly DatabaseChoice[] = [
  {
    value: 'sqlite',
    label: 'SQLite',
    hint: 'better-sqlite3',
    driver: 'better-sqlite3',
    dataDirectory: 'data',
    config: renderConfig(
      'sqlite',
      `    filename: './data/app.db',`
    ),
  },
  {
    value: 'postgresql',
    label: 'PostgreSQL',
    hint: 'pg',
    driver: 'pg',
    config: renderConfig(
      'postgresql',
      `    host: 'localhost',
    port: 5432,
    database: 'mydb',
    user: 'postgres',
    password: 'password',
    schema: 'public',`
    ),
  },
  {
    value: 'mysql',
    label: 'MySQL / MariaDB',
    hint: 'mysql2',
    driver: 'mysql2',
    config: renderConfig(
      'mysql',
      `    host: 'localhost',
    port: 3306,
    database: 'mydb',
    user: 'root',
    password: 'password',`
    ),
  },
  {
    value: 'sqlserver',
    label: 'SQL Server',
    hint: 'mssql',
    driver: 'mssql',
    config: renderConfig(
      'sqlserver',
      `    host: 'localhost',
    port: 1433,
    database: 'mydb',
    user: 'sa',
    password: 'YourStrong@Passw0rd',
    schema: 'dbo',
    encrypt: true,
    trustServerCertificate: false,`
    ),
  },
  {
    value: 'libsql',
    label: 'libSQL / Turso',
    hint: '@libsql/client',
    driver: '@libsql/client',
    dataDirectory: 'data',
    config: renderConfig(
      'libsql',
      `    url: 'file:./data/app.db',`
    ),
  },
  {
    value: 'duckdb',
    label: 'DuckDB',
    hint: '@duckdb/node-api',
    driver: '@duckdb/node-api',
    dataDirectory: 'data',
    config: renderConfig(
      'duckdb',
      `    path: './data/analytics.duckdb',
    schema: 'main',`
    ),
  },
  {
    value: 'mongodb',
    label: 'MongoDB',
    hint: 'mongodb',
    driver: 'mongodb',
    config: renderConfig(
      'mongodb',
      `    uri: 'mongodb://localhost:27017',
    database: 'mydb',`
    ),
  },
];

export function isAdapterId(value: string): value is AdapterId {
  return DATABASE_CHOICES.some((choice) => choice.value === value);
}

export function isPackageManager(value: string): value is PackageManager {
  return PACKAGE_MANAGERS.some((manager) => manager === value);
}

export function getDatabaseChoice(adapter: AdapterId): DatabaseChoice {
  const choice = DATABASE_CHOICES.find((item) => item.value === adapter);
  if (!choice) {
    throw new Error(`Unsupported database adapter: ${adapter}`);
  }
  return choice;
}

export function resolveTargetDirectory(
  input: string,
  cwd = process.cwd()
): string {
  const trimmed = input.trim() || '.';
  let expanded = trimmed;

  if (expanded === '~') {
    expanded = homedir();
  } else if (expanded.startsWith('~/') || expanded.startsWith('~\\')) {
    expanded = join(homedir(), expanded.slice(2));
  }

  return resolve(cwd, expanded);
}

export function ensureTargetDirectory(targetDir: string): boolean {
  if (existsSync(targetDir)) {
    if (!statSync(targetDir).isDirectory()) {
      throw new Error(`Target path is not a directory: ${targetDir}`);
    }
    return false;
  }

  mkdirSync(targetDir, { recursive: true });
  return true;
}

function packageNameFor(targetDir: string): string {
  const name = basename(targetDir)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 214);

  return name || 'any-db-studio-app';
}

export function ensurePackageJson(targetDir: string): boolean {
  const packageJsonPath = join(targetDir, 'package.json');
  if (existsSync(packageJsonPath)) return false;

  const packageJson = {
    name: packageNameFor(targetDir),
    version: '0.1.0',
    private: true,
    scripts: {
      'db:studio': 'db-studio',
    },
  };

  writeFileSync(
    packageJsonPath,
    `${JSON.stringify(packageJson, null, 2)}\n`,
    'utf8'
  );
  return true;
}

export function detectPackageManager(targetDir: string): PackageManager {
  const packageJsonPath = join(targetDir, 'package.json');

  if (existsSync(packageJsonPath)) {
    try {
      const parsed = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
        packageManager?: unknown;
      };

      if (typeof parsed.packageManager === 'string') {
        const name = parsed.packageManager.split('@')[0];
        if (isPackageManager(name)) return name;
      }
    } catch {
      // Ignore malformed package.json and fall back to lockfiles.
    }
  }

  if (existsSync(join(targetDir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(join(targetDir, 'yarn.lock'))) return 'yarn';
  if (
    existsSync(join(targetDir, 'bun.lock')) ||
    existsSync(join(targetDir, 'bun.lockb'))
  ) {
    return 'bun';
  }

  return 'npm';
}

export function getInstallCommands(
  packageManager: PackageManager,
  driver: string
): InstallCommand[] {
  switch (packageManager) {
    case 'npm':
      return [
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
          args: ['install', '--no-audit', '--no-fund', driver],
        },
      ];
    case 'pnpm':
      return [
        {
          command: 'pnpm',
          args: ['add', '--save-dev', 'any-db-studio'],
        },
        {
          command: 'pnpm',
          args: ['add', driver],
        },
      ];
    case 'yarn':
      return [
        {
          command: 'yarn',
          args: ['add', '--dev', 'any-db-studio'],
        },
        {
          command: 'yarn',
          args: ['add', driver],
        },
      ];
    case 'bun':
      return [
        {
          command: 'bun',
          args: ['add', '--dev', 'any-db-studio'],
        },
        {
          command: 'bun',
          args: ['add', driver],
        },
      ];
  }
}

export function formatInstallCommands(commands: InstallCommand[]): string {
  return commands
    .map((command) => `${command.command} ${command.args.join(' ')}`)
    .join(' && ');
}

export function defaultCommandRunner(
  command: InstallCommand,
  cwd: string
): void {
  const result = spawnSync(command.command, command.args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.error) {
    throw new Error(
      `Failed to run ${command.command}: ${result.error.message}`
    );
  }

  if (result.status !== 0) {
    throw new Error(
      `Command failed (${command.command} ${command.args.join(' ')}), exit code ${
        result.status ?? 'unknown'
      }`
    );
  }
}

export function writeConfigFile(
  configPath: string,
  config: string,
  force = false
): boolean {
  if (existsSync(configPath) && !force) return false;
  writeFileSync(configPath, config, 'utf8');
  return true;
}

const defaultLogger: ScaffoldLogger = {
  info: (message) => console.log(message),
  warn: (message) => console.warn(message),
  success: (message) => console.log(message),
};

export function scaffoldProject(options: ScaffoldOptions): ScaffoldResult {
  const logger = options.logger ?? defaultLogger;
  const targetDir = resolveTargetDirectory(options.directory, options.cwd);
  const choice = getDatabaseChoice(options.adapter);

  if (ensureTargetDirectory(targetDir)) {
    logger.info(`Created directory ${targetDir}`);
  }

  const packageJsonCreated = ensurePackageJson(targetDir);
  if (packageJsonCreated) {
    logger.info('Created package.json');
  }

  const configPath = join(targetDir, 'studio.config.ts');
  const configWritten = writeConfigFile(
    configPath,
    choice.config,
    options.force
  );

  if (configWritten) {
    logger.success(`Created ${configPath}`);
  } else {
    logger.warn(
      `Keeping existing ${configPath} (use --force to overwrite)`
    );
  }

  let dataDirectory: string | undefined;
  if (choice.dataDirectory) {
    dataDirectory = join(targetDir, choice.dataDirectory);
    if (!existsSync(dataDirectory)) {
      mkdirSync(dataDirectory, { recursive: true });
      logger.info(`Created ${dataDirectory}`);
    }
  }

  const packageManager =
    options.packageManager ?? detectPackageManager(targetDir);
  const commands = getInstallCommands(packageManager, choice.driver);
  let installed = false;

  if (options.install !== false) {
    const runCommand = options.runCommand ?? defaultCommandRunner;

    for (const command of commands) {
      logger.info(`Running ${command.command} ${command.args.join(' ')}`);
      try {
        runCommand(command, targetDir);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(
          `${message}\nInstall manually in ${targetDir}:\n  ${commands
            .map((item) => `${item.command} ${item.args.join(' ')}`)
            .join('\n  ')}`,
          { cause: error }
        );
      }
    }

    installed = true;
    logger.success(
      `Installed any-db-studio and ${choice.driver} with ${packageManager}`
    );
  }

  return {
    targetDir,
    configPath,
    configWritten,
    packageJsonCreated,
    ...(dataDirectory ? { dataDirectory } : {}),
    packageManager,
    driver: choice.driver,
    installed,
    commands,
  };
}
